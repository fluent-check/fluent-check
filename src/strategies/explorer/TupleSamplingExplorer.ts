import {Arbitrary, type FluentPick} from '../../arbitraries/index.js'
import {combineArbitrarySizes, FNV_OFFSET_BASIS, mix} from '../../arbitraries/util.js'
import type {ExecutableScenario} from '../../ExecutableScenario.js'
import type {QuantifierNode, Scenario} from '../../Scenario.js'
import type {StatisticsContext} from '../../statistics.js'
import type {Sampler} from '../Sampler.js'
import type {BoundTestCase} from '../types.js'
import {NestedLoopExplorer} from './NestedLoopExplorer.js'
import {recordArbitrarySample} from './recordArbitrarySample.js'
import type {ExplorationBudget, ExplorationResult, ProgressCallback} from './types/index.js'

type BindingPicks = FluentPick<unknown>[]

class BindingTuple extends Arbitrary<BindingPicks> {
  constructor(private readonly arbitraries: Arbitrary<unknown>[], private readonly cornerLimit: number) {
    super()
  }

  override size() {
    return combineArbitrarySizes(this.arbitraries, 'product')
  }

  override pick(generator: () => number): FluentPick<BindingPicks> | undefined {
    const value: BindingPicks = []
    for (const arbitrary of this.arbitraries) {
      const pick = arbitrary.pick(generator)
      if (pick === undefined) return undefined
      value.push(pick)
    }
    return {value, original: value}
  }

  override cornerCases(): FluentPick<BindingPicks>[] {
    if (this.cornerLimit === 0) return []
    const choices = this.arbitraries.map(arbitrary => arbitrary.cornerCases())
    const tuples: FluentPick<BindingPicks>[] = []
    const count = Math.min(this.cornerLimit, Math.max(...choices.map(corners => corners.length)))
    for (let index = 0; index < count; index++) {
      const value: BindingPicks = []
      for (const corners of choices) {
        const pick = corners[index % corners.length]
        if (pick === undefined) return []
        value.push(pick)
      }
      tuples.push({value, original: value})
    }
    return tuples
  }

  override canGenerate(pick: FluentPick<BindingPicks>): boolean {
    return pick.value.length === this.arbitraries.length && this.arbitraries.every((arbitrary, index) => {
      const component = pick.value[index]
      return component !== undefined && arbitrary.canGenerate(component)
    })
  }

  override hashCode() {
    const hashes = this.arbitraries.map(arbitrary => arbitrary.hashCode())
    return (tuple: unknown): number => {
      let hash = FNV_OFFSET_BASIS
      const picks = tuple as BindingPicks
      for (let index = 0; index < hashes.length; index++) {
        const hashComponent = hashes[index]
        if (hashComponent !== undefined) hash = mix(hash, hashComponent(picks[index]?.value))
      }
      return hash
    }
  }

  override equals() {
    const equalities = this.arbitraries.map(arbitrary => arbitrary.equals())
    return (left: unknown, right: unknown): boolean => equalities.every(
      (equals, index) => equals((left as BindingPicks)[index]?.value, (right as BindingPicks)[index]?.value)
    )
  }
}

/** Draws fresh complete tuples for multiple universal bindings, preserving nested existential evaluation. */
export class TupleSamplingExplorer<Rec extends {}> extends NestedLoopExplorer<Rec> {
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
    if (executable.hasExistential || executable.quantifiers.length <= 1 || budget.maxTests <= 0) {
      return super.explore(executable, property, sampler, budget, statisticsContext, detailedStatisticsEnabled,
        progressCallback)
    }

    const bindings = executable.nodes.filter((node): node is QuantifierNode => node.type === 'forall')
    const tuple = new BindingTuple(bindings.map(binding => binding.arbitrary), Math.min(8, budget.maxTests - 1))
    const ctx = this.createTraversalContext(
      executable, property, budget, new Map(), statisticsContext, detailedStatisticsEnabled, progressCallback
    )
    const testCase: Record<string, FluentPick<unknown>> = {}
    for (const {name} of bindings) {
      if (name === '__proto__') Object.defineProperty(testCase, name, {value: undefined, enumerable: true, writable: true})
    }

    for (const {value} of sampler.sample(tuple, budget.maxTests)) {
      const budgetOutcome = this.ensureBudget(ctx)
      if (budgetOutcome !== null) return this.toExplorationResult(budgetOutcome, ctx)

      for (let index = 0; index < bindings.length; index++) {
        const binding = bindings[index]
        const pick = value[index]
        if (binding === undefined || pick === undefined) break
        testCase[binding.name] = pick
        if (detailedStatisticsEnabled && statisticsContext !== undefined) {
          recordArbitrarySample(statisticsContext, binding.name, pick.value, binding.arbitrary)
        }
      }

      if (ctx.evaluator(testCase as BoundTestCase<Rec>, ctx.state) === 'failed') {
        return this.toExplorationResult(ctx.outcomes.fail(testCase as BoundTestCase<Rec>), ctx)
      }
    }

    const outcome = ctx.state.testsPassed === 0 ? ctx.outcomes.inconclusive(false) : ctx.outcomes.pass()
    return this.toExplorationResult(outcome, ctx)
  }
}
