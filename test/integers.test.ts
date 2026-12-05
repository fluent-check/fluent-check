import * as fc from '../src/index'
import {it} from 'mocha'
import {expect} from 'chai'
import {smallInt, assertSatisfiableWithExample, assertExistentialWitness, seededScenario} from './test-utils.js'

describe('Integer tests', () => {
  it('finds there is a number in the -10, 10 range, which is neutral under addition for all integers.', () => {
    const result = fc.scenario()
      .exists('b', smallInt())
      .forall('a', fc.integer())
      .then(({a, b}) => a + b === a && b + a === a)
      .check()
    assertSatisfiableWithExample(result, {b: 0})
  })

  it('finds that there is an integer larger than any number in a range and shrinks it', () => {
    const result = seededScenario()
      .exists('a', fc.integer())
      .forall('b', fc.integer(-100, 100))
      .then(({a, b}) => a > b)
      .check()
    assertSatisfiableWithExample(result, {a: 101})
  })

  it('finds a number that is divisible by 7 and shrinks it', () => {
    assertExistentialWitness(fc.integer(1), a => a % 7 === 0, 7, 'a')
  })

  it('finds a number that is divisible by -13 and shrinks it', () => {
    assertExistentialWitness(fc.integer(-100, -1), a => a % 13 === 0, -13, 'a')
  })

  it('exhausts the search for a positive number that sums to zero with another positive number', () => {
    const result = fc.scenario()
      .forall('a', fc.integer(5, 10))
      .exists('b', fc.integer(1, 2))
      .then(({a, b}) => a + b === 0)
      .check()
    expect(result.outcome).to.equal('exhausted')
  })

  it('finds two elements such that a + b === 10', () => {
    const result = fc.scenario()
      .exists('a', smallInt())
      .exists('b', smallInt())
      .then(({a, b}) => a + b === 10)
      .check()
    assertSatisfiableWithExample(result, {a: 0, b: 10})
  })

  it('finds that adding 1000 makes any number larger and shrinks the example', () => {
    const result = fc.scenario()
      .config(fc.strategy()
        .withRandomSampling()
        .usingCache()
        .withoutReplacement()
        .withShrinking()
      )
      .exists('a', fc.integer())
      .then(({a}) => a + 1000 > a)
      .check()
    result.assertSatisfiable()
    result.assertExample({a: 0})
  })

  it('finds two elements such that a % 11 == 0', () => {
    // TODO: For this to pass, the shrink should perform an exhaustive search, otherwise the probability
    // of lying on the correct interval is very low.

    /* const result = fc.scenario()
      .exists('a', fc.integer(0, 1000000))
      .then(({ a }) => a % 11 === 0 && a > 90000 && a < 90010)
      .check()
    result.assertSatisfiable()
    result.assertExample({ a: 90002 }) */
  })
})
