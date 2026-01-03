import {BetaDistribution} from '../statistics.js'
import type {EstimatedSize, FluentPick} from './types.js'
import type {HashFunction, EqualsFunction} from './Arbitrary.js'
import {type Arbitrary, NoArbitrary, WrappedArbitrary} from './internal.js'
import {estimatedSize, lowerCredibleInterval, upperCredibleInterval} from './util.js'
import {ArbitraryInteger} from './ArbitraryInteger.js'

export interface SpatialStatistics {
  passingValues: number[]
  failingValues: number[]
}

export type PatternType = 'lower_threshold' | 'upper_threshold' | 'range' | 'proportional' | 'unknown'

export interface DetectedPattern {
  type: PatternType
  confidence: number
  shrinkTarget?: number
}

function detectPattern(stats: SpatialStatistics): DetectedPattern {
  const { passingValues, failingValues } = stats
  if (passingValues.length < 5) return { type: 'unknown', confidence: 0 }

  const passes = [...passingValues].sort((a, b) => a - b)
  const fails = [...failingValues].sort((a, b) => a - b)

  const minPass = passes[0]!
  const maxPass = passes[passes.length - 1]!

  if (fails.length === 0) return { type: 'unknown', confidence: 0 }

  const minFail = fails[0]!
  const maxFail = fails[fails.length - 1]!
  const gap = 1

  // 1. Lower Threshold (x > k)
  if (minPass >= maxFail + gap) {
    return { type: 'lower_threshold', confidence: 0.9, shrinkTarget: minPass }
  }

  // 2. Upper Threshold (x < k)
  if (maxPass <= minFail - gap) {
    return { type: 'upper_threshold', confidence: 0.9, shrinkTarget: maxPass }
  }

  // Check for interleaving (Proportional/Range)
  const rangesOverlap = (minPass < maxFail) && (maxPass > minFail)
  if (rangesOverlap) {
    const failsBelow = fails.some(f => f < minPass)
    const failsAbove = fails.some(f => f > maxPass)

    if (failsBelow && failsAbove) {
      const failsInsidePassRange = fails.some(f => f >= minPass && f <= maxPass)
      if (!failsInsidePassRange) {
        // 3. Range (Inner)
        return { type: 'range', confidence: 0.8, shrinkTarget: minPass }
      }
    }
    return { type: 'proportional', confidence: 0.7 }
  }

  return { type: 'unknown', confidence: 0 }
}

export class FilteredArbitrary<A> extends WrappedArbitrary<A> {
  sizeEstimation: BetaDistribution
  static ENABLE_CONSTRUCTOR_WARMUP = true
  private spatialStats: SpatialStatistics | undefined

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
    // When no failures have been observed (beta === 1), the true acceptance rate could be 1.0.
    // The Beta distribution's quantile function cannot reach 1.0 with finite samples, so we
    // explicitly cap rateHigh at 1.0 to ensure the CI covers the full domain size.
    // See: docs/evidence/warm-start-open-questions.md "Critical Finding: The 10-Sample Warmup Limitation"
    const rateHigh = this.sizeEstimation.beta === 1
      ? 1.0
      : this.sizeEstimation.inv(upperCredibleInterval)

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
      
      const passes = this.f(pick.value)
      
      // Update spatial stats if it's a number
      if (typeof pick.value === 'number') {
        if (!this.spatialStats) this.spatialStats = { passingValues: [], failingValues: [] }
        if (passes) {
          this.spatialStats.passingValues.push(pick.value)
        } else {
          this.spatialStats.failingValues.push(pick.value)
        }
      }

      if (passes) { this.sizeEstimation.alpha += 1; return pick }
      this.sizeEstimation.beta += 1
      // If we have a pretty good confidence that the size < 1, we stop trying
    } while (this.baseArbitrary.size().value * this.sizeEstimation.inv(upperCredibleInterval) >= 1)

    return undefined
  }

  override cornerCases() { return this.baseArbitrary.cornerCases().filter(a => this.f(a.value)) }

  override shrink(initialValue: FluentPick<A>) {
    if (!this.f(initialValue.value)) return NoArbitrary

    // Pattern Recognition Logic (Study H5-E)
    if (this.spatialStats && this.baseArbitrary instanceof ArbitraryInteger) {
      const pattern = detectPattern(this.spatialStats)
      if (pattern.confidence >= 0.8 && pattern.shrinkTarget !== undefined) {
        // Optimization: Restrict the base arbitrary's domain to the likely valid region
        // This makes shrinking converge faster by avoiding the invalid region
        const current = initialValue.value as number
        const target = pattern.shrinkTarget
        const baseMin = this.baseArbitrary.min
        const baseMax = this.baseArbitrary.max

        let newMin = baseMin
        let newMax = baseMax
        
        if (pattern.type === 'lower_threshold') {
          // x > target. Valid values are >= target.
          // Restrict min to target.
          newMin = Math.max(baseMin, target)
        } else if (pattern.type === 'upper_threshold') {
          // x < target. Valid values are <= target.
          // Restrict max to target.
          newMax = Math.min(baseMax, target)
        } else if (pattern.type === 'range') {
          // Simplification: Assume range is centered or we want to stay within it.
          // If we are already in the range, restrict to it.
          // But 'target' in range pattern was minPass. 
          // Let's just use the observed bounds from stats?
          // For now, let's skip 'range' optimization to be safe, or just use the target as min/max clamp?
          // If we detected range [10, 90], and we are at 100 (wait, 100 fails).
          // We only shrink VALID values. So we are at 50.
          // If we are at 50, and range is 10..90.
          // We shouldn't change bounds unless we know better.
          // Let's stick to Thresholds for Phase 2 as planned in plausibility doc.
        }

        // Only apply if it actually restricts the domain
        if ((newMin > baseMin || newMax < baseMax) && pattern.type.includes('threshold')) {
             // Ensure current is within bounds (it should be if it passed the filter)
             // But strictly speaking, we construct the base to represent the "valid" set.
             const restrictedBase = new ArbitraryInteger(newMin, newMax)
             const shrunken = restrictedBase.shrink(initialValue as unknown as FluentPick<number>)
             
             if (shrunken !== NoArbitrary) {
                 return new FilteredArbitrary(shrunken as unknown as Arbitrary<A>, this.f, 2, 1)
             }
        }
      }
    }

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
