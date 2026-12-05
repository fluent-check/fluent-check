import type {FluentPick} from '../../arbitraries/index.js'
import type {ExecutableScenario} from '../../ExecutableScenario.js'
import type {QuantifierNode, Scenario} from '../../Scenario.js'
import {sampleSizeForConfidence, type ConfidenceGoal, type ConfidenceReport, type StatisticsContext} from '../../statistics.js'
import type {Sampler} from '../Sampler.js'
import type {BoundTestCase} from '../types.js'
import {NestedLoopExplorer} from './NestedLoopExplorer.js'
import {recordArbitrarySample} from './recordArbitrarySample.js'
import type {ExplorationBudget, ExplorationResult, ProgressCallback} from './types/index.js'
import {coverageDecisionAtLook, coveragePlan} from '../../statisticsCoverage.js'

export class IndependentExplorer<Rec extends {}> extends NestedLoopExplorer<Rec> {
  constructor(private readonly mode: 'confidence' | 'coverage') { super() }

  override explore(
    scenario: ExecutableScenario<Rec> | Scenario<Rec>,
    property: (testCase: Rec) => boolean,
    sampler: Sampler,
    budget: ExplorationBudget,
    statisticsContext?: StatisticsContext,
    detailedStatisticsEnabled = false,
    progressCallback?: ProgressCallback
  ): ExplorationResult<Rec> {
    const executable = this.toExecutableScenario(scenario)
    if (statisticsContext === undefined || executable.hasExistential || executable.quantifiers.length === 0) {
      return super.explore(executable, property, sampler, budget, statisticsContext, detailedStatisticsEnabled,
        progressCallback)
    }
    const ctx = this.createTraversalContext(
      executable, property, budget, new Map(), statisticsContext, detailedStatisticsEnabled, progressCallback
    )
    const {state} = ctx
    const coverage = this.mode === 'coverage'
    const target = coverage ? undefined : budget.targetConfidence
    const minimum = coverage ? undefined : budget.minConfidence
    const maxTests = Math.min(budget.maxTests, budget.maxIterations ?? Infinity)
    const limit = minimum === undefined ? maxTests : budget.maxIterations ?? maxTests
    const coverageOptions = budget.coverage
    const tally = state.coverage
    const plan = coverage && coverageOptions !== undefined && tally !== undefined
      ? coveragePlan(coverageOptions, limit, tally.thresholds.length) : undefined
    const lookInterval = plan?.lookInterval
    let completedLooks = 0
    let coverageDecided = false
    const interval = budget.confidenceCheckInterval ?? 100
    const passRateThreshold = budget.passRateThreshold ?? 0.999
    const logThreshold = Math.log(passRateThreshold)
    const passesNeeded = (level: number | undefined) => level === undefined
      ? Infinity
      : sampleSizeForConfidence(passRateThreshold, level)
    const targetPasses = passesNeeded(target)
    const minimumPasses = passesNeeded(minimum)
    const hasConfidenceGoal = target !== undefined || minimum !== undefined
    const generator = sampler.getGenerator()
    const bindings = executable.nodes.filter((node): node is QuantifierNode => node.type === 'forall')
    const picks: Record<string, FluentPick<unknown>> = {}
    if (bindings.some(node => node.name === '__proto__')) {
      Object.defineProperty(picks, '__proto__', {value: undefined, enumerable: true, writable: true})
    }
    const testCase = picks as BoundTestCase<Rec>
    let counterexample: BoundTestCase<Rec> | undefined
    let stopReason: ConfidenceReport['stopReason'] = 'draw-limit'

    draws: while (state.testsRun < limit) {
      if (budget.maxTime !== undefined && Date.now() - state.startTime > budget.maxTime) {
        stopReason = 'time-limit'
        break
      }
      for (const {name, arbitrary} of bindings) {
        const pick = arbitrary.pick(generator)
        if (pick === undefined) {
          stopReason = 'unavailable-draw'
          break draws
        }
        picks[name] = pick
        if (detailedStatisticsEnabled) {
          recordArbitrarySample(statisticsContext, name, pick.value, arbitrary)
        }
      }

      if (ctx.evaluator(testCase, state) === 'failed') {
        counterexample ??= {...testCase}
        if (!coverage) {
          stopReason = 'counterexample'
          break
        }
      }

      if (lookInterval !== undefined && tally !== undefined && plan !== undefined &&
          state.testsRun < limit && state.testsRun % lookInterval === 0) {
        completedLooks++
        const decision = coverageDecisionAtLook(tally.thresholds, tally.byTarget, state.testsRun, plan.perIntervalError)
        if (decision === 'missed' || (decision === 'met' && state.testsPassed + state.testsFailed > 0)) {
          coverageDecided = true
          break
        }
      }

      if ((target !== undefined && state.testsPassed >= targetPasses && state.testsRun % interval === 0) ||
          (minimum !== undefined && state.testsRun >= maxTests && state.testsPassed >= minimumPasses)) {
        stopReason = 'confidence-reached'
        break
      }
    }

    const exhausted = state.testsPassed === 0 || (hasConfidenceGoal
      ? state.testsPassed < targetPasses && (state.testsRun < maxTests || state.testsPassed < minimumPasses)
      : state.testsRun < limit && !coverageDecided)
    const result = counterexample !== undefined ? ctx.results.failed(counterexample)
      : exhausted ? ctx.results.exhausted()
        : ctx.results.passed()
    if (coverage) {
      const reachedCap = state.testsRun === limit && limit > 0
      const inference = {
        ...((reachedCap || coverageDecided) && tally !== undefined && {
          coverageHits: tally.byTarget.map(count => count.generated)
        }),
        ...(plan !== undefined && {coverageInference: {...plan, completedLooks: completedLooks + Number(reachedCap)}})
      }
      return this.withDetailedStats({...result, ...inference}, ctx)
    }

    const achievedConfidence = counterexample === undefined ? -Math.expm1(state.testsPassed * logThreshold) : 0
    const goals: ConfidenceGoal[] = []
    const goal = (kind: ConfidenceGoal['kind'], confidence: number, needed: number): ConfidenceGoal => ({
      kind, confidence,
      requiredPasses: Number.isFinite(needed) ? needed : null,
      remainingPasses: counterexample === undefined && Number.isFinite(needed) ? Math.max(0, needed - state.testsPassed) : null,
      met: counterexample === undefined && state.testsPassed >= needed
    })
    if (target !== undefined) goals.push(goal('target', target, targetPasses))
    if (minimum !== undefined) goals.push(goal('minimum', minimum, minimumPasses))
    const boundConfidence = target ?? minimum ?? 0.95
    const confidenceReport: ConfidenceReport = {
      method: 'independent-first-failure', passRateThreshold, achievedConfidence,
      validPasses: state.testsPassed, failures: state.testsFailed, discarded: state.skipped,
      drawLimit: limit, stopReason, goals,
      ...(counterexample === undefined && state.testsPassed > 0 && {
        failureRateBound: {confidence: boundConfidence, upper: -Math.expm1(Math.log1p(-boundConfidence) / state.testsPassed)}
      })
    }
    return this.withDetailedStats({...result, independentConfidence: achievedConfidence, confidenceReport}, ctx)
  }
}
