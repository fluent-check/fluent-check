import {BetaDistribution} from '../statistics.js'
import type {EstimatedSize, FluentPick} from './types.js'
import type {HashFunction, EqualsFunction} from './Arbitrary.js'
import {type Arbitrary, NoArbitrary, WrappedArbitrary} from './internal.js'
import {estimatedSize, lowerCredibleInterval, upperCredibleInterval} from './util.js'

export class FilteredArbitrary<A> extends WrappedArbitrary<A> {
  sizeEstimation: BetaDistribution
  static ENABLE_CONSTRUCTOR_WARMUP = true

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
    initialBeta = 1
  ) {
    super(baseArbitrary)
    this.sizeEstimation = new BetaDistribution(initialAlpha, initialBeta) // use 1,1 for .mean instead of .mode in point estimation

    // Warm-up with a deterministic seed to prime the estimator
    // This prevents the "Cold Start" problem where size() is called before any sampling
    if (FilteredArbitrary.ENABLE_CONSTRUCTOR_WARMUP) {
      const WARMUP_SEED = 0xCAFEBABE
      const WARMUP_SAMPLES = 10
      let seed = WARMUP_SEED
      const lcg = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0
        return (seed >>> 0) / 4294967296
      }

      // Sample a few times to get a rough initial estimate
      for (let i = 0; i < WARMUP_SAMPLES; i++) {
        this.pick(lcg)
      }
    }
  }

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

    const rateLow = this.sizeEstimation.inv(lowerCredibleInterval)
    const rateHigh = this.sizeEstimation.inv(upperCredibleInterval)

    return estimatedSize(
      Math.round(v * this.sizeEstimation.mode()),
      [
        Math.floor(baseLow * rateLow),
        Math.ceil(baseHigh * rateHigh)
      ]
    )
  }

  override pick(generator: () => number): FluentPick<A> | undefined {
    do {
      const pick = this.baseArbitrary.pick(generator)
      if (pick === undefined) break // TODO: update size estimation accordingly
      if (this.f(pick.value)) { this.sizeEstimation.alpha += 1; return pick }
      this.sizeEstimation.beta += 1
      // If we have a pretty good confidence that the size < 1, we stop trying
    } while (this.baseArbitrary.size().value * this.sizeEstimation.inv(upperCredibleInterval) >= 1)

    return undefined
  }

  override cornerCases() { return this.baseArbitrary.cornerCases().filter(a => this.f(a.value)) }

  override shrink(initialValue: FluentPick<A>) {
    if (!this.f(initialValue.value)) return NoArbitrary
    const shrunkBase = this.baseArbitrary.shrink(initialValue)

    // If the shrunk base arbitrary has corner cases and none of them satisfy
    // the predicate, treat it as empty instead of returning a filtered
    // arbitrary with non-zero size but no valid samples.
    const corners = shrunkBase.cornerCases()
    if (corners.length > 0 && !corners.some(c => this.f(c.value))) return NoArbitrary

    // Fast path: Default Cold Start (most common case)
    if (!FilteredArbitrary.WARM_START_STRATEGY) {
      return new FilteredArbitrary(shrunkBase, v => this.f(v), 2, 1)
    }

    // Slow path: Custom strategy for studies
    const { alpha: newAlpha, beta: newBeta } = FilteredArbitrary.WARM_START_STRATEGY(
      this.sizeEstimation.alpha,
      this.sizeEstimation.beta
    )

    return new FilteredArbitrary(shrunkBase, v => this.f(v), newAlpha, newBeta)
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
