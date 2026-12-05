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

  it('rejects partial arrays when an element arbitrary runs out of picks', () => {
    const arbitrary = fc.array(fc.integer(0, 9).filter(x => x === 8), 2, 2)
    expect(arbitrary.pick(() => 0)).to.equal(undefined)
  })
})
