import type {FluentPick} from './types.js'
import type {HashFunction, EqualsFunction} from './Arbitrary.js'
import {mapArbitrarySize, exactSize, shrinkBounds, FNV_OFFSET_BASIS, mix} from './util.js'
import {Arbitrary, ArbitraryInteger, MappedArbitrary} from './internal.js'
import * as fc from './index.js'

export class ArbitraryArray<A> extends Arbitrary<A[]> {
  constructor(public arbitrary: Arbitrary<A>, public min = 0, public max = 10) {
    super()
  }

  override size() {
    // https://en.wikipedia.org/wiki/Geometric_progression#Geometric_series
    const sizeUpTo = (v: number, max: number) => {
      return v === 1 ? max + 1 : (1 - v ** (max + 1)) / (1 - v)
    }
    return mapArbitrarySize(this.arbitrary.size(), v => {
      const value = sizeUpTo(v, this.max) - sizeUpTo(v, this.min - 1)
      return exactSize(value)
    })
  }

  override pick(generator: () => number): FluentPick<A[]> | undefined {
    const size = Math.floor(generator() * (this.max - this.min + 1)) + this.min
    const element = this.arbitrary
    const sample = element.sample
    // These built-in pick methods return a fresh record on every draw.
    const freshPick = element.pick === ArbitraryInteger.prototype.pick ||
      (element instanceof MappedArbitrary && element.pick === MappedArbitrary.prototype.pick &&
        element.mapFluentPick === MappedArbitrary.prototype.mapFluentPick)
    if (!freshPick || sample !== Arbitrary.prototype.sample || !Number.isInteger(size) || size < 0) {
      const picks = sample.call(element, size, generator)
      if (picks.length !== size) return undefined

      const value = picks.map(v => v.value)
      const original = picks.map(v => v.original)
      return {value, original: original.every(v => v === undefined) ? value : original}
    }

    const value: A[] = []
    const original: unknown[] = []
    let hasOriginal = false
    for (let index = 0; index < size; index++) {
      const pick = element.pick(generator)
      if (pick === undefined) return undefined
      value.push(pick.value)
      original.push(pick.original)
      hasOriginal ||= pick.original !== undefined
    }
    return {value, original: hasOriginal ? original : value}
  }

  override shrink(initial: FluentPick<A[]>): Arbitrary<A[]> {
    const bounds = shrinkBounds(initial.value.length, this.min)
    if (bounds === null) return fc.empty()
    const [lMin, lMax, uMin, uMax] = bounds
    return fc.union(fc.array(this.arbitrary, lMin, lMax), fc.array(this.arbitrary, uMin, uMax))
  }

  override canGenerate(pick: FluentPick<A[]>) {
    return pick.value.length >= this.min && pick.value.length <= this.max &&
           pick.value.every((v, i) => this.arbitrary.canGenerate({value: v, original: pick.original[i]}))
  }

  override cornerCases(): FluentPick<A[]>[] {
    // flatMap always produces defined values, so no filter needed
    return this.arbitrary.cornerCases().flatMap(cc => [
      {value: Array(this.min).fill(cc.value), original: Array(this.min).fill(cc.original)},
      {value: Array(this.max).fill(cc.value), original: Array(this.max).fill(cc.original)}
    ])
  }

  /** Composes element hash with length to create array hash */
  override hashCode(): HashFunction {
    const elementHash = this.arbitrary.hashCode()
    return (arr: unknown): number => {
      const a = arr as A[]
      let hash = FNV_OFFSET_BASIS
      hash = mix(hash, a.length)
      for (const elem of a) {
        hash = mix(hash, elementHash(elem))
      }
      return hash
    }
  }

  /** Composes element equality for array comparison */
  override equals(): EqualsFunction {
    const elementEquals = this.arbitrary.equals()
    return (a: unknown, b: unknown): boolean => {
      const arrA = a as A[]
      const arrB = b as A[]
      if (arrA.length !== arrB.length) return false
      return arrA.every((value, i) => elementEquals(value, arrB[i]))
    }
  }

  override toString(depth = 0): string {
    return ' '.repeat(depth * 2) +
      `Array Arbitrary: min = ${this.min} max = ${this.max}\n${this.arbitrary.toString(depth + 1)}`
  }
}
