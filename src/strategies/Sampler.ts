import type {Arbitrary, FluentPick, SamplingOptions} from '../arbitraries/index.js'
import {FluentRandomGenerator} from '../arbitraries/index.js'

function sampleBatch<A>(sampler: Sampler, arbitrary: Arbitrary<A>, count: number, options: SamplingOptions) {
  if (options.unique === true) {
    return options.biased === true ? arbitrary.sampleUniqueWithBias(count, sampler.getGenerator())
      : sampler.sampleUnique(arbitrary, count)
  }
  return options.biased === true ? sampler.sampleWithBias(arbitrary, count) : sampler.sample(arbitrary, count)
}

export function streamSamples<A>(
  sampler: Sampler, arbitrary: Arbitrary<A>, count: number, options: SamplingOptions = {}
): Iterable<FluentPick<A>> {
  return sampler.sampleStream?.(arbitrary, count, options) ?? sampleBatch(sampler, arbitrary, count, options)
}

const resolveGenerator = (config: SamplerConfig = {}): (() => number) => {
  if (config.generator !== undefined) return config.generator
  if (config.rngBuilder !== undefined && config.seed !== undefined) {
    return new FluentRandomGenerator(config.rngBuilder, config.seed).generator
  }
  return Math.random
}

/**
 * Configuration for a Sampler instance.
 */
export interface SamplerConfig {
  /**
   * Random number generator function.
   * Defaults to Math.random if not provided.
   */
  generator?: () => number
  /**
   * RNG builder function for creating new generators with seeds.
   * Used when creating new sampler instances.
   */
  rngBuilder?: (seed: number) => () => number
  /**
   * Seed for random number generation.
   * Used with rngBuilder to create deterministic generators.
   */
  seed?: number
}

/**
 * Interface for sampling values from arbitraries.
 *
 * The Sampler interface separates the concern of value generation from
 * execution control and shrinking logic, enabling cleaner composition
 * and better testability.
 */
export interface Sampler {
  /** Optional lazy sampling. Explorer callers can fall back to the existing batch methods. */
  sampleStream?<A>(arbitrary: Arbitrary<A>, count: number, options?: SamplingOptions): Iterable<FluentPick<A>>

  /**
   * Samples values from an arbitrary.
   *
   * @param arbitrary - The arbitrary to sample from
   * @param count - Maximum number of samples to generate
   * @returns Array of sampled values (length <= count)
   */
  sample<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[]

  /**
   * Samples values with bias toward corner cases.
   *
   * @param arbitrary - The arbitrary to sample from
   * @param count - Maximum number of samples to generate
   * @returns Array of sampled values including corner cases
   */
  sampleWithBias<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[]

  /**
   * Samples unique values from an arbitrary.
   *
   * @param arbitrary - The arbitrary to sample from
   * @param count - Maximum number of unique samples to generate
   * @returns Array of unique sampled values
   */
  sampleUnique<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[]

  /**
   * Gets the random number generator function used by this sampler.
   * Used by decorators that need to pass the generator to arbitrary methods.
   *
   * @returns The generator function
   */
  getGenerator(): () => number
}

/**
 * Base implementation of Sampler using random generation.
 *
 * This is the default sampler that performs basic random sampling
 * from arbitraries without any special behavior like caching or bias.
 */
export class RandomSampler implements Sampler {
  private readonly generator: () => number

  constructor(config: SamplerConfig = {}) {
    this.generator = resolveGenerator(config)
  }

  sample<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return arbitrary.sample(count, this.generator)
  }

  sampleWithBias<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return arbitrary.sampleWithBias(count, this.generator)
  }

  sampleUnique<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return arbitrary.sampleUnique(count, [], this.generator)
  }

  sampleStream<A>(arbitrary: Arbitrary<A>, count: number, options: SamplingOptions = {}): Iterable<FluentPick<A>> {
    if (this.constructor !== RandomSampler) return sampleBatch(this, arbitrary, count, options)
    return arbitrary.sampleStream(count, this.generator, options)
  }

  getGenerator(): () => number {
    return this.generator
  }
}

/**
 * Decorator that adds bias toward corner cases to another sampler.
 *
 * When sampling, this decorator prioritizes corner cases from the arbitrary
 * before generating random samples.
 */
export class BiasedSampler implements Sampler {
  /**
   * Creates a new BiasedSampler that wraps another sampler.
   *
   * @param baseSampler - The sampler to wrap
   */
  constructor(private readonly baseSampler: Sampler) {}

  sample<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return this.baseSampler.sampleWithBias(arbitrary, count)
  }

  sampleWithBias<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return this.baseSampler.sampleWithBias(arbitrary, count)
  }

  sampleUnique<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return arbitrary.sampleUniqueWithBias(count, this.getGenerator())
  }

  sampleStream<A>(arbitrary: Arbitrary<A>, count: number, options: SamplingOptions = {}): Iterable<FluentPick<A>> {
    if (this.constructor !== BiasedSampler) return sampleBatch(this, arbitrary, count, options)
    if (options.unique === true) return arbitrary.sampleStream(count, this.getGenerator(), {biased: true, unique: true})
    return streamSamples(this.baseSampler, arbitrary, count, {biased: true})
  }

  getGenerator(): () => number {
    return this.baseSampler.getGenerator()
  }
}

type BatchMethod = 'sample' | 'sampleWithBias' | 'sampleUnique'

/**
 * Decorator that caches samples from an arbitrary.
 *
 * When the same arbitrary is sampled multiple times, this decorator
 * returns the cached result instead of generating new samples.
 */
export class CachedSampler implements Sampler {
  private readonly cache = new WeakMap<Arbitrary<unknown>, Partial<Record<BatchMethod, FluentPick<unknown>[]>>>()

  /**
   * Creates a new CachedSampler that wraps another sampler.
   *
   * @param baseSampler - The sampler to wrap
   */
  constructor(private readonly baseSampler: Sampler) {}

  /**
   * Helper method that implements the common caching logic for all sample methods.
   *
   * @param arbitrary - The arbitrary to sample from
   * @param count - Maximum number of samples to generate
   * @param method - Batch policy to call on the base sampler if not cached
   * @returns Array of sampled values
   */
  private sampleAndCache<A>(
    arbitrary: Arbitrary<A>, count: number, method: BatchMethod
  ): FluentPick<A>[] {
    let byMethod = this.cache.get(arbitrary)
    if (byMethod === undefined) {
      byMethod = {}
      this.cache.set(arbitrary, byMethod)
    }
    const cached = byMethod[method]
    if (cached !== undefined && cached.length >= count) {
      return cached.slice(0, count) as FluentPick<A>[]
    }
    const samples = this.baseSampler[method](arbitrary, count)
    byMethod[method] = samples.slice()
    return samples
  }

  sample<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return this.sampleAndCache(arbitrary, count, 'sample')
  }

  sampleWithBias<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return this.sampleAndCache(arbitrary, count, 'sampleWithBias')
  }

  sampleUnique<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return this.sampleAndCache(arbitrary, count, 'sampleUnique')
  }

  sampleStream<A>(arbitrary: Arbitrary<A>, count: number, options: SamplingOptions = {}): Iterable<FluentPick<A>> {
    if (this.constructor !== CachedSampler) return sampleBatch(this, arbitrary, count, options)
    // An explorer can stop after any prefix. Only batch sampling populates the cache.
    return streamSamples(this.baseSampler, arbitrary, count, options)
  }

  getGenerator(): () => number {
    return this.baseSampler.getGenerator()
  }
}

/**
 * Decorator that ensures unique samples.
 *
 * This decorator filters out duplicate values when sampling,
 * using the arbitrary's equals function to determine uniqueness.
 */
export class DedupingSampler implements Sampler {
  /**
   * Creates a new DedupingSampler that wraps another sampler.
   *
   * @param baseSampler - The sampler to wrap
   */
  constructor(private readonly baseSampler: Sampler) {}

  sample<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return this.baseSampler.sampleUnique(arbitrary, count)
  }

  sampleWithBias<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return arbitrary.sampleUniqueWithBias(count, this.getGenerator())
  }

  sampleUnique<A>(arbitrary: Arbitrary<A>, count: number): FluentPick<A>[] {
    return this.baseSampler.sampleUnique(arbitrary, count)
  }

  sampleStream<A>(arbitrary: Arbitrary<A>, count: number, options: SamplingOptions = {}): Iterable<FluentPick<A>> {
    if (this.constructor !== DedupingSampler) return sampleBatch(this, arbitrary, count, options)
    if (options.biased === true) return arbitrary.sampleStream(count, this.getGenerator(), {biased: true, unique: true})
    return streamSamples(this.baseSampler, arbitrary, count, {unique: true})
  }

  getGenerator(): () => number {
    return this.baseSampler.getGenerator()
  }
}
