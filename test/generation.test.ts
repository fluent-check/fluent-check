import * as fc from '../src/index'
import {it, beforeEach} from 'mocha'
import {expect} from 'chai'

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
    expect(arbitrary.pick(() => 0)).to.equal(undefined)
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
