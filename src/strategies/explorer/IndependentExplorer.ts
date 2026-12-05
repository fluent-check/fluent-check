import type {FluentPick} from '../../arbitraries/index.js'
import type {ExecutableScenario} from '../../ExecutableScenario.js'
import type {QuantifierNode, Scenario} from '../../Scenario.js'
import type {StatisticsContext} from '../../statistics.js'
import type {Sampler} from '../Sampler.js'
import type {BoundTestCase} from '../types.js'
import {NestedLoopExplorer} from './NestedLoopExplorer.js'
import {recordArbitrarySample} from './recordArbitrarySample.js'
import type {ExplorationBudget, ExplorationResult, ProgressCallback} from './types/index.js'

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
    if (coverage) {
      state.coverageHits = executable.nodes.flatMap(node => node.type === 'cover' ? [0]
        : node.type === 'coverTable' ? Object.keys(node.categories).map(() => 0) : [])
    }
    const target = coverage ? undefined : budget.targetConfidence
    const minimum = coverage ? undefined : budget.minConfidence
    const maxTests = Math.min(budget.maxTests, budget.maxIterations ?? Infinity)
    const limit = minimum === undefined ? maxTests : budget.maxIterations ?? maxTests
    const interval = budget.confidenceCheckInterval ?? 100
    const logThreshold = Math.log(budget.passRateThreshold ?? 0.999)
    const passesNeeded = (level: number | undefined) => level === undefined
      ? Infinity
      : Math.max(1, Math.ceil(Math.log1p(-level) / logThreshold))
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

    draws: while (state.testsRun < limit) {
      if (budget.maxTime !== undefined && Date.now() - state.startTime > budget.maxTime) break
      for (const {name, arbitrary} of bindings) {
        const pick = arbitrary.pick(generator)
        if (pick === undefined) break draws
        picks[name] = pick
        if (detailedStatisticsEnabled) {
          recordArbitrarySample(statisticsContext, name, pick.value, arbitrary)
        }
      }

      if (ctx.evaluator(testCase, state) === 'failed') {
        counterexample ??= {...testCase}
        if (!coverage) break
      }

      if ((target !== undefined && state.testsPassed >= targetPasses && state.testsRun % interval === 0) ||
          (minimum !== undefined && state.testsRun >= maxTests && state.testsPassed >= minimumPasses)) {
        break
      }
    }

    const exhausted = state.testsPassed === 0 || (hasConfidenceGoal
      ? state.testsPassed < targetPasses && (state.testsRun < maxTests || state.testsPassed < minimumPasses)
      : state.testsRun < limit)
    const result = counterexample !== undefined ? ctx.results.failed(counterexample)
      : exhausted ? ctx.results.exhausted()
        : ctx.results.passed()
    const coverageHits = state.coverageHits
    const inference = coverage
      ? state.testsRun === limit && limit > 0 && coverageHits !== undefined ? {coverageHits} : {}
      : {independentConfidence: counterexample === undefined ? -Math.expm1(state.testsPassed * logThreshold) : 0}
    return this.withDetailedStats({...result, ...inference}, ctx)
  }
}
