import equal from 'fast-deep-equal'
import type {CoverageResult, FluentStatistics} from './statistics.js'

export type FluentOutcome = 'sampled-pass' | 'witness' | 'counterexample' | 'exhausted' | 'proven-pass' | 'proven-fail'
export type FluentExhaustionReason = 'budget-exhausted' | 'no-witness' | 'no-valid-tests'
  | 'discarded-tests' | 'non-enumerable-domain'
export type FluentResultReason = 'counterexample' | FluentExhaustionReason

export type FluentExhaustionDetail =
  | {readonly kind: 'unsupported-binding'; readonly name: string}
  | {readonly kind: 'limit'; readonly resource: 'predicate-evaluations' | 'binding-visits' | 'time'; readonly maximum: number}

/** Evidence that can be checked again with its saved quantified inputs fixed. */
export type FluentReplayEvidence<Inputs extends {}> =
  | {readonly kind: 'counterexample'; readonly bindings: Readonly<Inputs>}
  | {readonly kind: 'proven-pass'; readonly bindings: Readonly<Partial<Inputs>>}
  | {readonly kind: 'proven-fail'; readonly bindings: Readonly<Partial<Inputs>>}

export type FluentEvidence<Inputs extends {}> =
  | FluentReplayEvidence<Inputs>
  | {readonly kind: 'sampled-pass'}
  | {readonly kind: 'witness'; readonly bindings: Readonly<Partial<Inputs>>}
  | {readonly kind: 'exhausted'; readonly reason: FluentExhaustionReason; readonly detail?: FluentExhaustionDetail}

export class CoverageError<Rec extends {} = {}, Inputs extends {} = Partial<Rec>> extends Error {
  constructor(public readonly result: FluentResult<Rec, Inputs>, public readonly unmet: readonly CoverageResult[]) {
    const details = unmet.map(({label, requiredPercentage, observedPercentage, status, confidenceInterval: [lower, upper]}) =>
      `  - ${label}: required ${requiredPercentage}%, observed ${observedPercentage.toFixed(2)}% ` +
      `(CI: [${lower.toFixed(2)}, ${upper.toFixed(2)}], ${status})`)
    super(`Coverage requirements not satisfied:\n${details.join('\n')}`)
    this.name = 'CoverageError'
  }
}

export function describeExhaustion(
  result: Pick<FluentResult, 'reason' | 'statistics' | 'skipped'>,
  detail?: FluentExhaustionDetail
): string {
  const context = ` (${result.statistics.testsRun} tests, ${result.skipped} skipped)`
  switch (result.reason) {
    case 'no-witness': return `Search exhausted without finding a witness${context}`
    case 'no-valid-tests': return `Search exhausted without evaluating a valid test case${context}`
    case 'discarded-tests': return `Discarded cases prevented an exact decision${context}`
    case 'non-enumerable-domain': {
      const binding = detail?.kind === 'unsupported-binding' ? ` (binding ${JSON.stringify(detail.name)})` : ''
      return `Exact search requires a finite enumeration for every binding${binding}${context}`
    }
    default: {
      const limit = detail?.kind === 'limit' ? ` at the ${detail.resource} limit of ${detail.maximum}` : ''
      return `Search budget exhausted${limit}${context}`
    }
  }
}

export class FluentResult<Rec extends {} = {}, Inputs extends {} = Partial<Rec>> {
  readonly #bindings: Readonly<Partial<Inputs>> | undefined
  readonly #exhaustionDetail: FluentExhaustionDetail | undefined

  constructor(
    public readonly satisfiable = false,
    public example: Rec = {} as Rec,
    public readonly statistics: FluentStatistics,
    public readonly seed?: number,
    public skipped = 0,
    public readonly outcome: FluentOutcome = satisfiable ? 'sampled-pass' : 'counterexample',
    public readonly reason?: FluentResultReason,
    exhaustionDetail?: FluentExhaustionDetail) {
    this.#bindings = outcome === 'sampled-pass' || outcome === 'exhausted'
      ? undefined
      : Object.freeze({...example})
    this.#exhaustionDetail = exhaustionDetail
  }

  /** Inspect a result without treating a proof prefix or an empty example as a full assignment. */
  get evidence(): FluentEvidence<Inputs> {
    const kind = this.outcome
    switch (kind) {
      case 'sampled-pass':
        return {kind}
      case 'exhausted': {
        const reason = this.reason === undefined || this.reason === 'counterexample' ? 'budget-exhausted' : this.reason
        return {kind, reason, ...(this.#exhaustionDetail !== undefined && {detail: this.#exhaustionDetail})}
      }
      case 'counterexample':
        // The explorer retains all quantified values from the failing evaluation.
        return {kind, bindings: this.#bindings as Readonly<Inputs>}
      case 'witness':
      case 'proven-pass':
      case 'proven-fail':
        return {kind, bindings: this.#bindings as Readonly<Partial<Inputs>>}
    }
  }

  get completion(): 'complete' | 'exhausted' {
    return this.outcome === 'exhausted' ? 'exhausted' : 'complete'
  }

  /** Assert that the check produced an outcome within its search limits. */
  assertComplete(message?: string): void {
    if (this.outcome === 'exhausted') {
      const prefix = message !== undefined && message !== '' ? `${message}: ` : ''
      const seedStr = this.seed !== undefined ? ` (seed: ${this.seed})` : ''
      throw new Error(`${prefix}${describeExhaustion(this, this.#exhaustionDetail)}${seedStr}`)
    }
  }

  /** Requires a verdict of met for every coverage requirement unless inconclusive results are allowed. */
  assertCoverage({allowInconclusive = false}: {allowInconclusive?: boolean} = {}): void {
    const unmet = this.statistics.coverageResults?.filter(requirement =>
      requirement.status === 'missed' || (!allowInconclusive && requirement.status === 'inconclusive'))
    if (unmet !== undefined && unmet.length > 0) throw new CoverageError(this, unmet)
  }

  addExample<A>(name: string, value: A) {
    (this.example as Record<string, A>)[name] = value
  }

  /**
   * Increment the skip counter when a precondition fails.
   */
  addSkipped(count = 1) {
    this.skipped += count
  }

  /**
   * Assert that the property test found a satisfying example.
   * Throws an error with a descriptive message if the result is not satisfiable.
   *
   * @param message - Optional custom message prefix for the error
   * @throws Error if the result is not satisfiable
   *
   * @example
   * ```typescript
   * fc.scenario()
   *   .forall('x', fc.integer())
   *   .then(({ x }) => x + 0 === x)
   *   .check()
   *   .assertSatisfiable();
   * ```
   */
  assertSatisfiable(message?: string): void {
    if (!this.satisfiable) {
      this.assertComplete(message)
      const prefix = message !== undefined && message !== '' ? `${message}: ` : ''
      const exampleStr = JSON.stringify(this.example)
      const seedStr = this.seed !== undefined ? ` (seed: ${this.seed})` : ''
      if (this.outcome === 'proven-fail') {
        throw new Error(`${prefix}The finite-domain search proved the property false${seedStr}`)
      }
      throw new Error(`${prefix}Expected property to be satisfiable, but found counterexample: ${exampleStr}${seedStr}`)
    }
  }

  /**
   * Assert that the check established that the property is false.
   * Throws if the property passed or the search was inconclusive.
   *
   * @param message - Optional custom message prefix for the error
   * @throws Error if the result is satisfiable
   *
   * @example
   * ```typescript
   * fc.scenario()
   *   .forall('x', fc.integer())
   *   .then(({ x }) => x !== x)  // Always false
   *   .check()
   *   .assertNotSatisfiable();
   * ```
   */
  assertNotSatisfiable(message?: string): void {
    this.assertComplete(message)
    if (this.satisfiable) {
      const prefix = message !== undefined && message !== '' ? `${message}: ` : ''
      const exampleStr = JSON.stringify(this.example)
      const seedStr = this.seed !== undefined ? ` (seed: ${this.seed})` : ''
      throw new Error(`${prefix}Expected property to NOT be satisfiable, but found example: ${exampleStr}${seedStr}`)
    }
  }

  /**
   * Assert that the found example matches the expected partial object.
   * Performs a partial match: only the keys present in `expected` are compared.
   *
   * **Precondition:** The result must be satisfiable (i.e., `satisfiable === true`).
   * For non-satisfiable results, use `assertCounterExample` instead.
   *
   * @param expected - Partial object to match against the example
   * @param message - Optional custom message prefix for the error
   * @throws Error if the result is not satisfiable
   * @throws Error if any property in `expected` does not match the example
   *
   * @example
   * ```typescript
   * const result = fc.scenario()
   *   .exists('a', fc.integer())
   *   .forall('b', fc.integer(-10, 10))
   *   .then(({ a, b }) => a + b === b)
   *   .check();
   *
   * result.assertExample({ a: 0 });  // Partial match (also checks satisfiability)
   * ```
   */
  assertExample(expected: Partial<Rec>, message?: string): void {
    this.#assertExampleMatch(
      expected,
      message,
      true,
      'Expected result to be satisfiable to assert example, but result is not satisfiable',
      'Example mismatch'
    )
  }

  /**
   * Assert that the found counterexample matches the expected partial object.
   * Performs a partial match: only the keys present in `expected` are compared.
   *
   * **Precondition:** The result must not be satisfiable (i.e., `satisfiable === false`).
   * For satisfiable results, use `assertExample` instead.
   *
   * @param expected - Partial object to match against the counterexample
   * @param message - Optional custom message prefix for the error
   * @throws Error if the result is satisfiable
   * @throws Error if any property in `expected` does not match the counterexample
   *
   * @example
   * ```typescript
   * const result = fc.scenario()
   *   .forall('x', fc.integer(1, 10))
   *   .then(({ x }) => x < 0)  // Always false for positive integers
   *   .check();
   *
   * result.assertCounterExample({ x: 1 });  // Partial match (also checks non-satisfiability)
   * ```
   */
  assertCounterExample(expected: Partial<Rec>, message?: string): void {
    if (this.outcome === 'proven-fail') {
      const prefix = message !== undefined && message !== '' ? `${message}: ` : ''
      throw new Error(`${prefix}The finite-domain proof has no single counterexample`)
    }
    this.#assertExampleMatch(
      expected,
      message,
      false,
      'Expected result to NOT be satisfiable to assert counterexample, but result is satisfiable',
      'Counterexample mismatch'
    )
  }

  /**
   * Internal helper to assert that the example/counterexample matches expected values.
   *
   * @param expected - Partial object to match against
   * @param message - Optional custom message prefix
   * @param requireSatisfiable - Whether the result must be satisfiable (true) or not satisfiable (false)
   * @param preconditionError - Error message if precondition fails
   * @param mismatchErrorPrefix - Prefix for mismatch error message
   */
  #assertExampleMatch(
    expected: Partial<Rec>,
    message: string | undefined,
    requireSatisfiable: boolean,
    preconditionError: string,
    mismatchErrorPrefix: string
  ): void {
    this.assertComplete(message)
    if (this.satisfiable !== requireSatisfiable) {
      const prefix = message !== undefined && message !== '' ? `${message}: ` : ''
      const seedStr = this.seed !== undefined ? ` (seed: ${this.seed})` : ''
      throw new Error(`${prefix}${preconditionError}${seedStr}`)
    }

    const mismatches: string[] = []

    for (const key of Object.keys(expected) as Array<keyof Rec>) {
      const expectedValue = expected[key]
      const actualValue = this.example[key]

      if (!equal(expectedValue, actualValue)) {
        mismatches.push(`${String(key)}: expected ${JSON.stringify(expectedValue)}, got ${JSON.stringify(actualValue)}`)
      }
    }

    if (mismatches.length > 0) {
      const prefix = message !== undefined && message !== '' ? `${message}: ` : ''
      const seedStr = this.seed !== undefined ? ` (seed: ${this.seed})` : ''
      throw new Error(`${prefix}${mismatchErrorPrefix} - ${mismatches.join('; ')}${seedStr}`)
    }
  }
}
