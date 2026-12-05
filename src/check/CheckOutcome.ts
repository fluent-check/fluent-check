import type {StatisticsAggregationInput} from '../statisticsAggregator.js'
import type {FluentExhaustionDetail, FluentResultReason} from '../FluentResult.js'

/**
 * Outcome of check() after exploration and optional shrinking.
 *
 * Each variant carries:
 * - `kind`: discriminant for exhaustive switching
 * - `satisfiable`: whether the property held
 * - `example`: the witness or counterexample (typed as Rec)
 * - `statisticsInput`: pre-built input for the aggregator
 */
export type CheckOutcome<Rec extends {}> =
  | ForallPassOutcome<Rec>
  | ExistsPassOutcome<Rec>
  | ExhaustedOutcome<Rec>
  | FailedOutcome<Rec>
  | ProvenOutcome<Rec>

interface BaseOutcome<Rec extends {}> {
  readonly satisfiable: boolean
  readonly example: Rec
  readonly reason?: FluentResultReason
  readonly statisticsInput: StatisticsAggregationInput
}

export interface ForallPassOutcome<Rec extends {}> extends BaseOutcome<Rec> {
  readonly kind: 'sampled-pass'
  readonly satisfiable: true
}

export interface ExistsPassOutcome<Rec extends {}> extends BaseOutcome<Rec> {
  readonly kind: 'witness'
  readonly satisfiable: true
}

export interface ExhaustedOutcome<Rec extends {}> extends BaseOutcome<Rec> {
  readonly kind: 'exhausted'
  readonly detail?: FluentExhaustionDetail
  // satisfiable depends on hasExistential
}

export interface FailedOutcome<Rec extends {}> extends BaseOutcome<Rec> {
  readonly kind: 'counterexample'
  readonly satisfiable: false
}

export interface ProvenOutcome<Rec extends {}> extends BaseOutcome<Rec> {
  readonly kind: 'proven-pass' | 'proven-fail'
}
