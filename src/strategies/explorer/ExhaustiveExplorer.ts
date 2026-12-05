import type {FluentPick} from '../../arbitraries/index.js'
import type {ExecutableScenario} from '../../ExecutableScenario.js'
import type {FluentExhaustionDetail} from '../../FluentResult.js'
import type {QuantifierNode, Scenario} from '../../Scenario.js'
import type {StatisticsContext} from '../../statistics.js'
import type {Sampler} from '../Sampler.js'
import type {BoundTestCase} from '../types.js'
import {NestedLoopExplorer} from './NestedLoopExplorer.js'
import {recordArbitrarySample} from './recordArbitrarySample.js'
import type {ExplorationBudget, ExplorationResult, ProgressCallback} from './types/index.js'

/** Decides a bounded quantified property by visiting its finite domains in quantifier order. */
export class ExhaustiveExplorer<Rec extends {}> extends NestedLoopExplorer<Rec> {
  override explore(
    scenario: ExecutableScenario<Rec> | Scenario<Rec>,
    property: (testCase: Rec) => boolean,
    _sampler: Sampler,
    budget: ExplorationBudget,
    statisticsContext?: StatisticsContext,
    detailedStatisticsEnabled = false,
    progressCallback?: ProgressCallback
  ): ExplorationResult<Rec> {
    const executable = this.toExecutableScenario(scenario)
    const ctx = this.createTraversalContext(
      executable, property, budget, new Map(), statisticsContext, detailedStatisticsEnabled, progressCallback
    )
    const finish = (result: ExplorationResult<Rec>) => this.withDetailedStats({...result, exhaustive: true}, ctx)
    const bindings = executable.nodes.filter((node): node is QuantifierNode =>
      node.type === 'forall' || node.type === 'exists')
    const domains: {binding: QuantifierNode; values: Iterable<FluentPick<unknown>>}[] = []
    for (const binding of bindings) {
      const values = binding.arbitrary.enumerate()
      if (values === undefined) {
        return finish({
          ...ctx.results.exhausted(), reason: 'non-enumerable-domain',
          detail: {kind: 'unsupported-binding', name: binding.name}
        })
      }
      domains.push({binding, values})
    }

    const maxTests = Math.max(0, Math.min(budget.maxTests, budget.maxIterations ?? Infinity))
    // The secondary limit bounds work when empty branches contribute no property evaluations.
    const maxVisits = maxTests * Math.max(1, bindings.length)
    let visits = 0
    const picks: Record<string, FluentPick<unknown>> = {}
    if (bindings.some(({name}) => name === '__proto__')) {
      Object.defineProperty(picks, '__proto__', {value: undefined, enumerable: true, writable: true})
    }
    const testCase = picks as BoundTestCase<Rec>
    let detail: FluentExhaustionDetail | undefined
    const reachedLimit = (resource: 'predicate-evaluations' | 'binding-visits' | 'time', maximum: number) => {
      ctx.state.budgetExceeded = true
      detail = {kind: 'limit', resource, maximum}
      return undefined
    }
    let emptySuffix = false

    const visit = (index: number): boolean | undefined => {
      const domain = domains[index]
      if (domain === undefined) {
        if (ctx.state.testsRun >= maxTests) return reachedLimit('predicate-evaluations', maxTests)
        if (budget.maxTime !== undefined && Date.now() - ctx.state.startTime > budget.maxTime) {
          return reachedLimit('time', budget.maxTime)
        }
        const result = ctx.evaluator(testCase, ctx.state)
        return result === 'skipped' ? undefined : result === 'passed'
      }

      const {binding, values} = domain
      const target = binding.type === 'exists'
      let inconclusive = false
      let nonEmpty = false
      for (const pick of values) {
        nonEmpty = true
        if (visits >= maxVisits) return reachedLimit('binding-visits', maxVisits)
        if (budget.maxTime !== undefined && Date.now() - ctx.state.startTime > budget.maxTime) {
          return reachedLimit('time', budget.maxTime)
        }
        visits++
        picks[binding.name] = pick
        if (detailedStatisticsEnabled && statisticsContext !== undefined) {
          recordArbitrarySample(statisticsContext, binding.name, pick.value, binding.arbitrary)
        }
        const holds = visit(index + 1)
        // An empty domain makes the suffix constant for every assignment to the preceding bindings.
        if (emptySuffix) return holds
        if (holds === target) return target
        if (ctx.state.budgetExceeded) return undefined
        if (holds === undefined) inconclusive = true
      }
      emptySuffix = !nonEmpty
      return inconclusive ? undefined : !target
    }

    const holds = visit(0)
    if (holds === undefined) {
      return finish({
        ...ctx.results.exhausted(),
        reason: ctx.state.budgetExceeded ? 'budget-exhausted' : 'discarded-tests',
        ...(detail !== undefined && {detail})
      })
    }
    if (!holds && !executable.hasExistential) return finish(ctx.results.failed(testCase))
    if (holds && bindings.length > 0 && bindings.every(binding => binding.type === 'exists')) {
      return finish(ctx.results.passed(testCase))
    }

    const leading: Record<string, FluentPick<unknown>> = Object.create(null)
    const leadingType = holds ? 'exists' : 'forall'
    for (const binding of bindings) {
      if (binding.type !== leadingType) break
      const pick = picks[binding.name]
      if (pick !== undefined) leading[binding.name] = pick
    }
    return finish(ctx.results.proven(holds, Object.keys(leading).length > 0 ? leading as BoundTestCase<Rec> : undefined))
  }
}
