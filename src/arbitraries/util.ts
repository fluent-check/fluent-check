import type {ArbitrarySize, ExactSize, EstimatedSize} from './types.js'

const UINT32_SIZE = 0x100000000

function mulberry32Word(seed: number): () => number {
  return function () {
    seed = (seed + 0x6D2B79F5) | 0
    let t = seed
    t = Math.imul(t ^ t >>> 15, t | 1)
    t ^= t + Math.imul(t ^ t >>> 7, t | 61)
    return (t ^ t >>> 14) >>> 0
  }
}

/** xoshiro128** 1.1 by David Blackman and Sebastiano Vigna.
 * @see https://prng.di.unimi.it/xoshiro128starstar.c
 */
export function xoshiro128StarStar(seed: number): () => number {
  const seedWord = mulberry32Word(seed)
  let a = seedWord()
  let b = seedWord()
  let c = seedWord()
  let d = seedWord()
  if ((a | b | c | d) === 0) a = 1

  return () => {
    const product = Math.imul(b, 5)
    const result = Math.imul((product << 7) | (product >>> 25), 9)
    const shifted = b << 9

    c ^= a
    d ^= b
    b ^= c
    a ^= d
    c ^= shifted
    d = (d << 11) | (d >>> 21)

    return (result >>> 0) / UINT32_SIZE
  }
}

// ============================================================================
// Value Identity Utilities
// ============================================================================

/**
 * FNV-1a hash mixing function. Combines an existing hash with a new value.
 * Uses 32-bit arithmetic for performance.
 */
export const mix = (hash: number, value: number): number => {
  hash ^= value
  hash = Math.imul(hash, 0x01000193)
  return hash >>> 0  // Convert to unsigned 32-bit
}

/** FNV-1a offset basis for 32-bit hash */
export const FNV_OFFSET_BASIS = 0x811c9dc5

/**
 * Converts a string to a 32-bit hash using FNV-1a algorithm.
 */
export const stringToHash = (s: string): number => {
  let hash = FNV_OFFSET_BASIS
  for (let i = 0; i < s.length; i++) {
    hash = mix(hash, s.charCodeAt(i))
  }
  return hash
}

/**
 * Converts a double (floating-point) to a 32-bit hash.
 * Handles special cases: NaN, -0, Infinity.
 */
export const doubleToHash = (d: number): number => {
  // Handle special cases
  if (Number.isNaN(d)) return 0x7fc00000  // NaN has a specific hash
  if (d === 0) return 0  // Both +0 and -0 hash to 0 for consistency with Object.is semantics at equals level
  if (!Number.isFinite(d)) return d > 0 ? 0x7f800000 : 0xff800000  // +/-Infinity

  // For regular numbers, use a combination of integer and fractional parts
  const intPart = Math.trunc(d) | 0
  const fracPart = Math.abs(d - intPart)

  // Mix integer part with scaled fractional part
  let hash = FNV_OFFSET_BASIS
  hash = mix(hash, intPart)
  if (fracPart !== 0) {
    // Scale fractional part to an integer for mixing
    hash = mix(hash, Math.round(fracPart * 0x7fffffff))
  }
  return hash
}

// ============================================================================
// Size Utilities
// ============================================================================

/** Internal access to the same point estimate as `size().value`, without its interval. */
export const pointSize = Symbol('pointSize')

export function getPointSize(arbitrary: {size(): ArbitrarySize; [pointSize]?(): number}): number {
  return arbitrary[pointSize]?.() ?? arbitrary.size().value
}

/** Factory function for creating exact size values */
export const exactSize = (value: number): ExactSize => ({type: 'exact', value})

/** Factory function for creating estimated size values with credible interval */
export const estimatedSize = (value: number, credibleInterval: [number, number]): EstimatedSize =>
  ({type: 'estimated', value, credibleInterval})

export const NilArbitrarySize: ExactSize = exactSize(0)
export const significance = 0.90
export const lowerCredibleInterval = (1 - significance) / 2
export const upperCredibleInterval = 1 - lowerCredibleInterval

export function mapArbitrarySize(sz: ArbitrarySize, f: (v: number) => ArbitrarySize): ArbitrarySize {
  const result = f(sz.value)
  if (sz.type === 'exact' && result.type === 'exact') {
    return exactSize(result.value)
  }
  const interval = result.type === 'estimated'
    ? result.credibleInterval
    : [result.value, result.value] as [number, number]
  return estimatedSize(result.value, interval)
}

/**
 * Computes the combined size of multiple arbitraries.
 *
 * For products (tuples, records): sizes are multiplied, intervals are multiplied.
 * For sums (unions): sizes are added, intervals are added.
 *
 * @param arbitraries - Iterable of arbitraries to combine
 * @param operation - 'product' for cartesian product (tuples, records), 'sum' for union types
 * @returns Combined size, marked as estimated if any input is estimated
 */
export function combineArbitrarySizes(
  arbitraries: Iterable<{size(): ArbitrarySize}>,
  operation: 'product' | 'sum'
): ArbitrarySize {
  let value = operation === 'product' ? 1 : 0
  let lower = operation === 'product' ? 1 : 0
  let upper = operation === 'product' ? 1 : 0
  let isEstimated = false

  for (const a of arbitraries) {
    const size = a.size()
    if (size.type === 'estimated') {
      isEstimated = true
      const [lo, hi] = size.credibleInterval
      if (operation === 'product') {
        lower *= lo
        upper *= hi
      } else {
        lower += lo
        upper += hi
      }
    } else {
      if (operation === 'product') {
        lower *= size.value
        upper *= size.value
      } else {
        lower += size.value
        upper += size.value
      }
    }
    value = operation === 'product' ? value * size.value : value + size.value
  }

  return isEstimated ? estimatedSize(value, [lower, upper]) : exactSize(value)
}

export function stringify(object: unknown): string {
  if (object instanceof Object || Array.isArray(object)) {
    return JSON.stringify(object)
  }
  return String(object)
}

// ============================================================================
// Collection Utilities
// ============================================================================

/**
 * Computes shrink bounds for binary-search shrinking of collections.
 * Returns null if already at minimum size (no shrinking possible).
 *
 * @param currentLength - Current collection length
 * @param min - Minimum allowed length
 * @returns Shrink bounds [lowerMin, lowerMax, upperMin, upperMax] or null
 */
export function shrinkBounds(
  currentLength: number,
  min: number
): [number, number, number, number] | null {
  if (min === currentLength) return null

  const middle = Math.floor((min + currentLength) / 2)
  const end = currentLength - 1

  return [min, middle, middle + 1, end]
}

/**
 * Maps a given number to a printable character.
 *
 * https://www.ascii-code.com/
 */
export const printableCharactersMapper = (v: number): number => {
  if (v < 0x1f) return v + 0x20             // ASCII control characters
  else if (v >= 0xd800 && v < 0xe000) return 0x20  // Reserved UTF-16 surrogates
  else return v
}

/**
 * Maps a given number to base64.
 *
 * https://base64.guru/learn/base64-characters
 */
export const base64Mapper = (v: number): number => {
  return v < 26 ? v + 65 :
    v < 52 ? v + 71 :
      v < 62 ? v - 4 :
        v === 62 ? 43 :
          47
}

/**
 * Maps a given number to UTF-8 encoding. Values between 0xD800 and 0xDFFF are specifically reserved for
 * use with UTF-16 [https://tools.ietf.org/html/rfc2781].
 *
 * https://tools.ietf.org/html/rfc3629
 */
export const utf8Mapper = (v: number): number => {
  // Adjusting reserved UTF-16 surrogates
  if (v >= 0xd800 && v < 0xe000) return 0x20
  else return v
}
