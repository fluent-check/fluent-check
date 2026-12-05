import type {BoundTestCase} from '../../types.js'
import type {ExplorationState} from '../types/ExplorationState.js'
import type {
  ExplorationPassed, ExplorationFailed, ExplorationExhausted, ExplorationProven
} from '../types/ExplorationResult.js'

/** Builds exploration results with the actual counts of passing and discarded tests. */
export class ExplorationResultBuilder<Rec extends {}> {
  constructor(private readonly state: ExplorationState) {}

  private counts() {
    return {
      testsRun: this.state.testsRun,
      skipped: this.state.skipped,
      testsPassed: this.state.testsPassed,
      ...(this.state.labels.size > 0 && {labels: Object.fromEntries(this.state.labels)})
    }
  }

  passed(witness?: BoundTestCase<Rec>): ExplorationPassed<Rec> {
    return {outcome: 'passed', ...this.counts(), ...(witness !== undefined && {witness})}
  }

  failed(counterexample: BoundTestCase<Rec>): ExplorationFailed<Rec> {
    return {outcome: 'failed', counterexample, ...this.counts()}
  }

  exhausted(): ExplorationExhausted {
    return {outcome: 'exhausted', ...this.counts()}
  }

  proven(satisfiable: boolean, bindings?: Partial<BoundTestCase<Rec>>): ExplorationProven<Rec> {
    return {outcome: 'proven', exhaustive: true, satisfiable, ...this.counts(), ...(bindings !== undefined && {bindings})}
  }
}
