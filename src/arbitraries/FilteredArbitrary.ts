import {BetaDistribution} from '../statistics.js'
import type {EstimatedSize, FluentPick} from './types.js'
import type {HashFunction, EqualsFunction} from './Arbitrary.js'
import {type Arbitrary, NoArbitrary, WrappedArbitrary} from './internal.js'
import {estimatedSize, getPointSize, lowerCredibleInterval, pointSize, upperCredibleInterval} from './util.js'
import {ArbitraryInteger} from './ArbitraryInteger.js'

interface BoundaryObservations {
  passes: number
  minPass: number
  maxPass: number
  minFail: number
  maxFail: number
  failingValues: number[]
}

function suggestBoundary({passes, minPass, maxPass, minFail, maxFail, failingValues}: BoundaryObservations) {
  if (passes < 5 || failingValues.length === 0) return undefined
  if (minPass >= maxFail + 1) return minPass
  if (maxPass <= minFail - 1) return maxPass
  if (minFail < minPass && maxPass < maxFail &&
      !failingValues.some(value => value >= minPass && value <= maxPass)) {
    return minPass
  }
  return undefined
}

const MAX_FILTER_DRAWS = 2048
const MAX_SHRINK_FILTER_DRAWS = 128

interface FilterState {
  estimate: BetaDistribution
  boundaryObservations?: BoundaryObservations
  triedPreferred?: true
}

interface FilterDrawBudget { remaining: number }

let checkStates: WeakMap<object, FilterState> | undefined
let drawBudget: FilterDrawBudget | undefined

/** Checks run synchronously. A nested check gets its own estimates and rejection budget. */
export function withFilteredSampling<R>(patternRecognition: boolean, check: () => R): R {
  const previousStates = checkStates
  const previousBudget = drawBudget
  const previousPatternRecognition = FilteredArbitrary.ENABLE_PATTERN_RECOGNITION
  checkStates = new WeakMap()
  drawBudget = undefined
  FilteredArbitrary.ENABLE_PATTERN_RECOGNITION = patternRecognition
  try {
    return check()
  } finally {
    checkStates = previousStates
    drawBudget = previousBudget
    FilteredArbitrary.ENABLE_PATTERN_RECOGNITION = previousPatternRecognition
  }
}

function withinDrawBudget<R>(limit: number, sample: (budget: FilterDrawBudget) => R): R {
  if (drawBudget !== undefined) return sample(drawBudget)
  const budget = {remaining: limit}
  drawBudget = budget
  try {
    return sample(budget)
  } finally {
    drawBudget = undefined
  }
}

export class FilteredArbitrary<A> extends WrappedArbitrary<A> {
  static ENABLE_CONSTRUCTOR_WARMUP = true
  static ENABLE_PATTERN_RECOGNITION = false
  private readonly standalone: FilterState
  private readonly initialAlpha: number
  private readonly initialBeta: number
  private preferredCandidate: FluentPick<A> | undefined

  /**
   * Optional strategy to determine the initial alpha/beta for a shrunk arbitrary.
   * If undefined, defaults to Cold Start (alpha=2, beta=1).
   * Used for internal studies to override shrinking behavior.
   */
  static WARM_START_STRATEGY?: (parentAlpha: number, parentBeta: number) => { alpha: number, beta: number }

  constructor(
    override readonly baseArbitrary: Arbitrary<A>,
    public readonly f: (a: A) => boolean,
    initialAlpha = 2,
    initialBeta = 1,
    private readonly fromShrink = false
  ) {
    super(baseArbitrary)
    const estimate = new BetaDistribution(initialAlpha, initialBeta)
    this.standalone = {estimate}

    // Warm-up with a deterministic seed to prime the estimator
    // This prevents the "Cold Start" problem where size() is called before any sampling
    if (FilteredArbitrary.ENABLE_CONSTRUCTOR_WARMUP && !fromShrink) {
      const WARMUP_SEED = 0xCAFEBABE
      const WARMUP_SAMPLES = 10
      let seed = WARMUP_SEED
      const lcg = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0
        return (seed >>> 0) / 4294967296
      }

      withinDrawBudget(MAX_FILTER_DRAWS, budget => {
        for (let i = 0; i < WARMUP_SAMPLES && budget.remaining > 0; i++) {
          const pick = this.baseArbitrary.pick(lcg)
          if (pick === undefined || budget.remaining === 0) break
          budget.remaining--
          this.observe(pick, this.standalone)
        }
      })
    }
    this.initialAlpha = estimate.alpha
    this.initialBeta = estimate.beta
  }

  private state(): FilterState {
    if (checkStates === undefined) return this.standalone
    let state = checkStates.get(this)
    if (state === undefined) {
      state = {estimate: new BetaDistribution(this.initialAlpha, this.initialBeta)}
      checkStates.set(this, state)
    }
    return state
  }

  get sizeEstimation(): BetaDistribution { return this.state().estimate }
  set sizeEstimation(estimate: BetaDistribution) { this.state().estimate = estimate }

  override size(): EstimatedSize {
    // TODO: Still not sure if we should use mode or mean for estimating the size (depends on which error we are trying
    // to minimize, L1 or L2)
    // Also, this assumes we estimate a continuous interval between 0 and 1;
    // We could try to change this to a beta-binomial distribution, which would provide us a discrete approach
    // for when we know the exact base population size.
    const baseSize = this.baseArbitrary.size()
    const v = baseSize.value

    const baseLow = baseSize.type === 'estimated' ? baseSize.credibleInterval[0] : v
    const baseHigh = baseSize.type === 'estimated' ? baseSize.credibleInterval[1] : v

    const estimate = this.sizeEstimation
    const rateLow = estimate.inv(lowerCredibleInterval)
    // When no failures have been observed (beta === 1), the true acceptance rate could be 1.0.
    // The Beta distribution's quantile function cannot reach 1.0 with finite samples, so we
    // explicitly cap rateHigh at 1.0 to ensure the CI covers the full domain size.
    // See: docs/evidence/warm-start-open-questions.md "Critical Finding: The 10-Sample Warmup Limitation"
    const rateHigh = estimate.beta === 1
      ? 1.0
      : estimate.inv(upperCredibleInterval)

    return estimatedSize(
      this.estimateCount(v, estimate),
      [
        Math.floor(baseLow * rateLow),
        Math.ceil(baseHigh * rateHigh)
      ]
    )
  }

  override [pointSize](): number {
    if (this.size !== FilteredArbitrary.prototype.size) return super[pointSize]()
    return this.estimateCount(getPointSize(this.baseArbitrary), this.sizeEstimation)
  }

  private estimateCount(baseSize: number, estimate: BetaDistribution): number {
    return Math.round(baseSize * estimate.mode())
  }

  private observe(pick: FluentPick<A>, state: FilterState): boolean {
    const {value} = pick
    const passes = this.f(value)
    const count = passes ? 'alpha' : 'beta'
    state.estimate[count]++
    if (state !== this.standalone) this.standalone.estimate[count]++

    if (FilteredArbitrary.ENABLE_PATTERN_RECOGNITION && this.baseArbitrary instanceof ArbitraryInteger &&
        typeof value === 'number' && Number.isFinite(value)) {
      const stats = state.boundaryObservations ??= {
        passes: 0, minPass: Infinity, maxPass: -Infinity, minFail: Infinity, maxFail: -Infinity, failingValues: []
      }
      if (passes) {
        stats.passes++
        stats.minPass = Math.min(stats.minPass, value)
        stats.maxPass = Math.max(stats.maxPass, value)
      } else {
        stats.minFail = Math.min(stats.minFail, value)
        stats.maxFail = Math.max(stats.maxFail, value)
        stats.failingValues.push(value)
      }
    }
    return passes
  }

  override pick(generator: () => number): FluentPick<A> | undefined {
    return withinDrawBudget(this.fromShrink ? MAX_SHRINK_FILTER_DRAWS : MAX_FILTER_DRAWS, budget => {
      const state = this.state()
      while (budget.remaining > 0) {
        const preferred = state.triedPreferred === true ? undefined : this.preferredCandidate
        if (preferred !== undefined) state.triedPreferred = true
        const pick = preferred ?? this.baseArbitrary.pick(generator)
        if (pick === undefined || budget.remaining === 0) break

        budget.remaining--
        if (this.observe(pick, state)) return pick
      }

      return undefined
    })
  }

  override cornerCases() { return this.baseArbitrary.cornerCases().filter(a => this.f(a.value)) }

  override shrink(initialValue: FluentPick<A>): Arbitrary<A> {
    if (!this.f(initialValue.value)) return NoArbitrary

    const shrunkBase = this.baseArbitrary.shrink(initialValue)
    if (shrunkBase === NoArbitrary) return NoArbitrary

    const {estimate, boundaryObservations} = this.state()
    const prior = FilteredArbitrary.WARM_START_STRATEGY?.(estimate.alpha, estimate.beta)
    const candidates = new FilteredArbitrary(shrunkBase, this.f, prior?.alpha ?? 2, prior?.beta ?? 1, true)

    if (FilteredArbitrary.ENABLE_PATTERN_RECOGNITION && boundaryObservations !== undefined) {
      const target = suggestBoundary(boundaryObservations)
      if (target !== undefined) {
        // The inferred boundary gets one attempt. The original candidate space stays available.
        const preferred = {value: target, original: target} as FluentPick<A>
        if (this.isShrunken(preferred, initialValue) && shrunkBase.canGenerate(preferred)) {
          candidates.preferredCandidate = preferred
        }
      }
    }

    return candidates
  }

  override isShrunken(candidate: FluentPick<A>, current: FluentPick<A>): boolean {
    return this.baseArbitrary.isShrunken(candidate, current)
  }

  override canGenerate(pick: FluentPick<A>) {
    return this.baseArbitrary.canGenerate(pick) && this.f(pick.value)
  }

  /** Delegates to base arbitrary's hash function */
  override hashCode(): HashFunction {
    return this.baseArbitrary.hashCode()
  }

  /** Delegates to base arbitrary's equals function */
  override equals(): EqualsFunction {
    return this.baseArbitrary.equals()
  }

  override toString(depth = 0) {
    return ' '.repeat(depth * 2) +
      `Filtered Arbitrary: f = ${this.f.toString()}\n` + this.baseArbitrary.toString(depth + 1)
  }
}
