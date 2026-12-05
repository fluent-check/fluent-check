import type {BoundTestCase} from '../../types.js'
import type {
  ArbitraryStatistics, ConfidenceReport, CoverageInference, CoverageObservations, TargetStatistics
} from '../../../statistics.js'
import type {FluentExhaustionDetail} from '../../../FluentResult.js'

/**
 * Detailed statistics from exploration (optional).
 */
export interface DetailedExplorationStats {
  /** Per-arbitrary statistics (only when detailed statistics enabled) */
  arbitraryStats?: Record<string, ArbitraryStatistics>
  /** Event counts (if any events were recorded) */
  events?: Record<string, number>
  /** Target statistics (if any targets were recorded) */
  targets?: Record<string, TargetStatistics>
}

interface ExplorationCounts {
  readonly testsRun: number
  readonly skipped: number
  readonly testsPassed?: number
  readonly exhaustive?: true
  readonly independentConfidence?: number
  readonly confidenceReport?: ConfidenceReport
  readonly coverageHits?: readonly number[]
  readonly coverageObservations?: CoverageObservations
  readonly coverageInference?: CoverageInference
  readonly labels?: Record<string, number>
  readonly detailedStats?: DetailedExplorationStats
}

export type ExplorationResult<Rec extends {}> =
  | ExplorationPassed<Rec>
  | ExplorationFailed<Rec>
  | ExplorationExhausted
  | ExplorationProven<Rec>

/** A successful check, with a witness for existential scenarios when available. */
export interface ExplorationPassed<Rec extends {} = {}> extends ExplorationCounts {
  readonly outcome: 'passed'
  readonly witness?: BoundTestCase<Rec>
}

/** A counterexample was found. */
export interface ExplorationFailed<Rec extends {} = {}> extends ExplorationCounts {
  readonly outcome: 'failed'
  readonly counterexample: BoundTestCase<Rec>
}

/** The search ended without enough evidence to decide the property. */
export interface ExplorationExhausted extends ExplorationCounts {
  readonly outcome: 'exhausted'
  readonly reason?: 'budget-exhausted' | 'discarded-tests' | 'non-enumerable-domain'
  readonly detail?: FluentExhaustionDetail
}

/** An exact decision with any leading bindings that witness or refute the formula. */
export interface ExplorationProven<Rec extends {} = {}> extends ExplorationCounts {
  readonly outcome: 'proven'
  readonly exhaustive: true
  readonly satisfiable: boolean
  readonly bindings?: Partial<BoundTestCase<Rec>>
}
