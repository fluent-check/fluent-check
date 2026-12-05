import * as fc from '../src/index'
import {it, beforeEach} from 'mocha'
import {expect} from 'chai'
import {withFilteredSampling} from '../src/arbitraries/FilteredArbitrary.js'
import {FluentRandomGenerator} from '../src/arbitraries/types.js'

describe('Generation tests', () => {
  let prng: (seed: number) => () => number

  beforeEach(() =>
    prng = (seed: number) => () => (seed = seed * 16807 % 2147483647) / 2147483647
  )

  it('The generator factory is working as expected', () => {
    const rng1 = prng(1)
    const rng2 = prng(1)

    const case1 = Array(10).fill(0).map(_ => rng1())
    const case2 = Array(10).fill(0).map(_ => rng2())
    const case3 = Array(10).fill(0).map(_ => rng1())

    expect(case1).to.eql(case2)
    expect(case1).to.not.eql(case3)
  })

  it('Sampling two similar arbitraries with the same rng produces the same values', () => {
    expect(fc.integer(-10, 10).sample(10, prng(1))).to.eql(fc.integer(-10, 10).sample(10, prng(1)))
  })

  it('Sampling two similar arbitraries with different rng produces different values', () => {
    expect(fc.integer(-10, 10).sample(10, prng(1))).to.not.eql(fc.integer(-10, 10).sample(10, prng(2)))
  })

  it('matches the reference xoshiro128** sequence and resets to its seed', () => {
    const rng = new FluentRandomGenerator(undefined, 42)
    const words = () => Array.from({length: 6}, () => rng.generator() * 2 ** 32)
    const expected = [659792398, 3357786954, 1462362331, 1298412218, 1201978535, 1788221357]
    expect(words()).to.deep.equal(expected)
    rng.initialize()
    expect(words()).to.deep.equal(expected)
  })

  it('retains a single custom draw at the 32-bit width boundary', () => {
    let calls = 0
    const pick = fc.integer(0, 2 ** 32 - 1).pick(() => { calls++; return 0.5 })
    expect(pick).to.deep.equal({value: 2 ** 31, original: 2 ** 31})
    expect(calls).to.equal(1)
  })

  it('can draw both endpoints and their neighbors in wide ranges', () => {
    const {MIN_SAFE_INTEGER: smallest, MAX_SAFE_INTEGER: largest} = Number
    const wordSize = 1n << 32n
    const bounds = [
      [42, 2 ** 32 + 42],
      [smallest, 0],
      [0, largest],
      [smallest, 1],
      [smallest, largest]
    ] as const
    for (const [min, max] of bounds) {
      const width = BigInt(max) - BigInt(min) + 1n
      const signed = width > 1n << 53n
      const encodedWidth = signed ? 1n << 54n : width
      const bits = (encodedWidth - 1n).toString(2).length
      for (const value of [min, min + 1, max - 1, max]) {
        const encoded = signed ? (1n << 53n) + BigInt(value) : BigInt(value) - BigInt(min)
        const draws = [Number(encoded / wordSize) / 2 ** (bits - 32), Number(encoded % wordSize) / 2 ** 32]
        const pick = fc.integer(min, max).pick(() => {
          const draw = draws.shift()
          if (draw === undefined) throw new Error('Candidate took more than two draws')
          return draw
        })
        expect(pick).to.deep.equal({value, original: value})
        expect(draws).to.be.empty
      }
    }
  })

  it('retries invalid wide candidates and bounds rejection with a constant custom source', () => {
    const draws = [0.5, 1 / 2 ** 32, 0, 1 / 2 ** 32]
    const value = fc.integer(17, 2 ** 32 + 17).pick(() => draws.shift() ?? 0)
    expect(value).to.deep.equal({value: 18, original: 18})
    expect(draws).to.be.empty

    let calls = 0
    expect(fc.integer().pick(() => { calls++; return 0 })).to.be.undefined
    expect(calls).to.equal(128)
  })

  it('replays wide draws with varied low bits and can check an even-integer filter', () => {
    const input = fc.integer()
    const run = (seed: number) => {
      const values: number[] = []
      fc.scenario().config(fc.strategy().withSampleSize(1000))
        .forall('x', input).then(({x}) => { values.push(x); return true }).check({seed}).assertSatisfiable()
      return values
    }
    const values = run(42)
    expect(values).to.have.length(1000)
    expect(values.every(Number.isSafeInteger)).to.equal(true)
    expect(values.some(x => x % 2 === 0)).to.equal(true)
    expect(values.some(x => x % 2 !== 0)).to.equal(true)
    expect(new Set(values.map(x => x & 0x3fffff)).size).to.be.greaterThan(950)
    expect(run(42)).to.deep.equal(values)
    expect(run(43)).not.to.deep.equal(values)

    const result = fc.scenario().config(fc.strategy().withSampleSize(100))
      .forall('x', input.filter(x => x % 2 === 0)).then(({x}) => x % 2 === 0).check({seed: 42})
    expect(result.outcome).to.equal('sampled-pass')
    expect(result.statistics.testsRun).to.equal(100)
  })

  it('Generator generates different values for two similar arbitraries without generator specification', () => {
    expect(fc.scenario()
      .forall('a', fc.integer(-10, 10))
      .forall('b', fc.integer(-10, 10))
      .then(({a, b}) => a === b)
      .check()).to.have.property('satisfiable', false)
  })

  it('Generator generates different values for two similar arbitraries with generator specification', () => {
    expect(fc.scenario()
      .withGenerator(prng)
      .forall('a', fc.integer(-10, 10))
      .forall('b', fc.integer(-10, 10))
      .then(({a, b}) => a === b)
      .check()).to.have.property('satisfiable', false)
  })

  it('replays the contents and lengths of generated arrays by seed', () => {
    const arbitrary = fc.array(fc.integer(-100, 100), 1, 4)
    expect(arbitrary.sample(12, prng(1))).to.deep.equal(arbitrary.sample(12, prng(1)))
    expect(arbitrary.sample(12, prng(1))).not.to.deep.equal(arbitrary.sample(12, prng(2)))
  })

  it('uses an element arbitrary batch override and preserves array pick provenance', () => {
    class BatchOnly extends fc.Arbitrary<number> {
      override size() { return {type: 'exact' as const, value: 1} }
      override pick(): never { throw new Error('Expected batch sampling') }
      override canGenerate() { return true }
      override sample(sampleSize = 10) {
        return Array.from({length: sampleSize}, (_, i) => ({value: i, original: String(i)}))
      }
    }

    expect(fc.array(new BatchOnly(), 2, 2).pick(() => 0)).to.deep.equal({value: [0, 1], original: ['0', '1']})

    const input = fc.array(fc.integer(0, 9).map(x => x + 10), 2, 2)
    const draws = [0, 0.24, 0.85]
    expect(input.pick(() => draws.shift() ?? 0)).to.deep.equal({value: [12, 18], original: [2, 8]})
    expect(draws).to.be.empty
  })

  it('keeps the batch path for custom element pick methods', () => {
    class ReusesPick extends fc.Arbitrary<number> {
      private readonly current = {value: 0}
      override size() { return {type: 'exact' as const, value: 2} }
      override canGenerate() { return true }
      override pick() {
        this.current.value++
        return this.current
      }
    }
    expect(fc.array(new ReusesPick(), 2, 2).pick(() => 0)).to.deep.equal({value: [2, 2], original: [2, 2]})
  })

  it('selects union branches using the current point estimate through filters and maps', () => {
    const branches = () => [
      fc.integer(0, 100).filter(x => x % 3 === 0).map(x => x + 1),
      fc.integer(120, 200).filter(x => x % 2 === 0)
    ] as const
    const expected = branches()
    const arbitrary = fc.union(...branches())
    const source = prng(42)
    const reference = prng(42)
    for (let i = 0; i < 80; i++) {
      const first = expected[0].size().value
      const total = first + expected[1].size().value
      const index = Math.floor(reference() * total) < first ? 0 : 1
      expect(arbitrary.pick(source)).to.deep.equal(expected[index].pick(reference))
    }
  })

  it('respects a custom size on a union component', () => {
    const filtered = fc.integer(1, 10).filter(() => true)
    filtered.size = () => ({type: 'estimated', value: 0, credibleInterval: [0, 0]})
    expect(fc.union(filtered, fc.constant(99)).pick(() => 0)?.value).to.equal(99)
  })

  it('does not replace the configured seed with a one-check override', () => {
    const strategy = fc.strategy().withSampleSize(1).withRandomGenerator(prng, 17)
    const scenario = fc.scenario().config(strategy).forall('x', fc.integer(0, 100)).then(() => false)
    const first = scenario.check()
    expect(scenario.check({seed: 9999}).seed).to.equal(9999)
    const replay = scenario.check()
    expect(replay.seed).to.equal(17)
    expect(replay.example).to.deep.equal(first.example)
  })

  it('rejects partial arrays when an element arbitrary runs out of picks', () => {
    const arbitrary = fc.array(fc.integer(0, 9).filter(x => x === 8), 2, 2)
    expect(arbitrary.pick(() => 0)).to.equal(undefined)
  })

  it('bounds construction and sampling of a wide rejecting filter', () => {
    let calls = 0
    const arbitrary = fc.integer().filter(() => {
      calls++
      if (calls > 2058) throw new Error('Filter exceeded its rejection budget')
      return false
    })
    expect(calls).to.equal(10)
    expect(arbitrary.pick(() => 0.5)).to.equal(undefined)
    expect(calls).to.equal(2058)

    const result = fc.scenario().config(fc.strategy().withSampleSize(1))
      .forall('x', fc.integer().filter(() => false)).then(() => true).check()
    expect(result).to.include({outcome: 'exhausted', reason: 'no-valid-tests'})
  })

  it('shares one rejection budget across mapped and nested filters', () => {
    let innerCalls = 0
    let outerCalls = 0
    const inner = fc.integer(0, 2).filter(x => { innerCalls++; return x === 1 })
    const outer = inner.map(x => x).filter(() => { outerCalls++; return false })
    innerCalls = 0
    outerCalls = 0
    let draw = 0
    expect(outer.pick(() => (draw++ % 2) / 2)).to.equal(undefined)
    expect(outerCalls).to.be.greaterThan(0)
    expect(innerCalls + outerCalls).to.equal(2048)
  })

  it('prioritizes observed boundaries and keeps regular picks available after the suggestion', () => {
    const fixtures = [
      {filter: (x: number) => x >= 50, values: [10, 50, 57, 64, 73, 89], initial: 90, preferred: 50},
      {filter: (x: number) => x <= -50, values: [-10, -50, -57, -64, -73, -89], initial: -90, preferred: -50},
      {filter: (x: number) => x >= 20 && x <= 80, values: [10, 90, 20, 21, 30, 55, 70], initial: 75, preferred: 20}
    ]
    for (const {filter, values, initial, preferred} of fixtures) {
      withFilteredSampling(true, () => {
        const input = fc.integer(-100, 100).filter(filter)
        const draws = values.map(value => (value + 100.5) / 201)
        for (let i = 0; i < 5; i++) input.pick(() => draws.shift() ?? 0)
        expect(draws).to.be.empty

        const candidates = input.shrink({value: initial})
        expect(candidates.pick(() => 0.99)?.value).to.equal(preferred)
        let drawsUsed = 0
        const regular = candidates.pick(() => initial < 0 && drawsUsed++ > 0 ? 0.01 : 0.99)?.value
        expect(regular).to.be.a('number').and.not.equal(preferred)
      })
    }
  })

  it('falls back when an observed rejection lies inside the accepted range', () => {
    withFilteredSampling(true, () => {
      const input = fc.integer(-100, 100).filter(x => x >= 20 && x <= 80 && x !== 45)
      const draws = [10, 90, 45, 20, 21, 30, 55, 70].map(value => (value + 100.5) / 201)
      for (let i = 0; i < 5; i++) input.pick(() => draws.shift() ?? 0)
      expect(draws).to.be.empty
      expect(input.shrink({value: 75}).pick(() => 0.99)?.value).to.equal(74)
    })
  })

  it('replays a filtered union independently of other runs on the same generator', () => {
    const sparse = fc.integer(0, 200).filter(x => x % 17 === 0)
    const values: number[] = []
    const scenario = fc.scenario().config(fc.strategy().withSampleSize(20))
      .forall('x', fc.union(sparse, fc.constant(-1)))
      .then(({x}) => { values.push(x); return true })
    const run = (seed: number) => {
      values.length = 0
      scenario.check({seed}).assertSatisfiable()
      return [...values]
    }

    const first = run(1)
    expect(first).to.have.length(20)
    run(3)
    expect(run(1)).to.deep.equal(first)
  })

  it('restores the outer filter sampler after a reentrant check', () => {
    const shared = fc.integer(0, 100).filter(x => x % 5 === 0)
    const inner = fc.scenario().config(fc.strategy().withSampleSize(17))
      .forall('x', shared).then(() => true)
    let reenter = false
    const outer = fc.union(shared, fc.constant(-1)).filter(() => {
      if (reenter) inner.check({seed: 777}).assertSatisfiable()
      return true
    })
    const values: number[] = []
    const scenario = fc.scenario().config(fc.strategy().withSampleSize(12)).forall('x', outer)
      .then(({x}) => { values.push(x); return true })
    scenario.check({seed: 31})
    const first = values.splice(0)
    reenter = true
    scenario.check({seed: 31})
    expect(values).to.deep.equal(first)
  })
})
