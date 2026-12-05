import type {ExactSize, FluentPick} from './types.js'
import type {HashFunction, EqualsFunction} from './Arbitrary.js'
import {Arbitrary, NoArbitrary} from './internal.js'
import {exactSize} from './util.js'
import * as fc from './index.js'

const UINT32_SIZE = 0x100000000
const WIDE_PICK_ATTEMPTS = 64

function pickWideInteger(min: number, max: number, distance: number, generator: () => number) {
  // Large crossing ranges need a signed candidate to keep every low bit representable.
  const signed = distance >= 2 ** 53
  const shift = signed ? 10 : Math.clz32(Math.floor(distance / UINT32_SIZE))
  const highOffset = signed ? 2 ** 21 : 0
  const lower = signed ? min : 0
  const upper = signed ? max : distance

  for (let attempt = 0; attempt < WIDE_PICK_ATTEMPTS; attempt++) {
    const high = (Math.floor(generator() * UINT32_SIZE) >>> shift) - highOffset
    const candidate = high * UINT32_SIZE + Math.floor(generator() * UINT32_SIZE)
    if (candidate >= lower && candidate <= upper) return signed ? candidate : min + candidate
  }
  return undefined
}

export class ArbitraryInteger extends Arbitrary<number> {
  constructor(public min = Number.MIN_SAFE_INTEGER, public max = Number.MAX_SAFE_INTEGER) {
    super()
  }

  override size(): ExactSize {
    return exactSize(this.max - this.min + 1)
  }

  override pick(generator: () => number) {
    const {min, max} = this
    const distance = max - min
    const value = distance >= UINT32_SIZE && Number.isSafeInteger(min) && Number.isSafeInteger(max)
      ? pickWideInteger(min, max, distance, generator)
      : Math.floor(generator() * (distance + 1)) + min
    return value === undefined ? undefined : {value, original: value}
  }

  override enumerate(): Iterable<FluentPick<number>> | undefined {
    const {min, max} = this
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) return undefined
    return {
      *[Symbol.iterator]() {
        for (let value = min; value <= max; value++) yield {value, original: value}
      }
    }
  }

  override cornerCases() {
    const middle = Math.round((this.min + this.max) / 2)
    const ccs = [... new Set(this.min < 0 && this.max > 0 ?
      [0, this.min, middle, this.max] : [this.min, middle, this.max])]
      .toSorted((a,b) => Math.abs(a) - Math.abs(b))

    return ccs.map(value => ({value, original: value}))
  }

  override shrink(initial: FluentPick<number>): Arbitrary<number> {
    if (initial.value > 0) {
      const target = Math.max(0, this.min)
      const current = initial.value - 1

      if (current < target) return NoArbitrary

      // Binary search: weighted union heavily favoring smaller interval
      // 80% from [target, mid], 20% from [mid+1, current]
      // This gives O(log N) convergence while still allowing exploration
      const mid = Math.floor((target + current) / 2)
      if (mid > target && mid < current) {
        return fc.weighted([
          [0.8, fc.integer(target, mid)],
          [0.2, fc.integer(mid + 1, current)]
        ])
      }
      return fc.integer(target, current)
    } else if (initial.value < 0) {
      const target = Math.min(0, this.max)
      const current = initial.value + 1

      if (current > target) return NoArbitrary

      // Binary search: weighted union heavily favoring smaller interval
      const mid = Math.ceil((current + target) / 2)
      if (mid < target && mid > current) {
        return fc.weighted([
          [0.8, fc.integer(mid, target)],
          [0.2, fc.integer(current, mid - 1)]
        ])
      }
      return fc.integer(current, target)
    }

    return NoArbitrary
  }

  override canGenerate(pick: FluentPick<number>) {
    return pick.value >= this.min && pick.value <= this.max
  }

  /** Efficient integer hash - uses identity (truncated to 32-bit) */
  override hashCode(): HashFunction {
    return (v: unknown): number => (v as number) | 0
  }

  /** Efficient integer equality - uses strict equality */
  override equals(): EqualsFunction {
    return (a: unknown, b: unknown): boolean => a === b
  }

  override isShrunken(candidate: FluentPick<number>, current: FluentPick<number>): boolean {
    return Math.abs(candidate.value) < Math.abs(current.value)
  }

  override toString(depth = 0) {
    return ' '.repeat(2 * depth) + `Integer Arbitrary: min = ${this.min} max = ${this.max}`
  }
}
