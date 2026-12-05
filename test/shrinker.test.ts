import {describe, it} from 'mocha'
import {expect} from 'chai'
import * as fc from '../src/index.js'
import {FilteredArbitrary} from '../src/arbitraries/FilteredArbitrary.js'
import {buildPartialExecutableScenario} from '../src/strategies/Shrinker.js'

describe('PerArbitraryShrinker', () => {
  it('evaluates a fully bound shrink candidate once, including its fixtures', () => {
    const fixtures: number[] = []
    const checked: number[] = []
    const result = fc.scenario()
      .config(fc.strategy().withSampleSize(1).withShrinking(100).withShrinkingStrategy('round-robin')
        .withRandomGenerator(() => () => 0.99))
      .forall('x', fc.integer(0, 1))
      .given('value', ({x}) => { fixtures.push(x); return x })
      .then(({value}) => { checked.push(value); return value === 0 })
      .check({seed: 1})

    expect(result.outcome).to.equal('counterexample')
    expect(checked).to.deep.equal([1, 0])
    expect(fixtures).to.deep.equal(checked)
  })

  it('continues exploring unfixed suffixes while shrinking an earlier binding', () => {
    const checked: [number, number][] = []
    const result = fc.scenario()
      .config(fc.strategy().withSampleSize(1).withShrinking(100).withShrinkingStrategy('round-robin')
        .withRandomGenerator(() => {
          const draws = [0.9, 0.9, 0.1, 0.9]
          return () => draws.shift() ?? 0.1
        }))
      .forall('x', fc.integer(0, 1))
      .forall('y', fc.integer(0, 1))
      .then(({x, y}) => { checked.push([x, y]); return y === 0 })
      .check({seed: 1})

    expect(result.example).to.deep.equal({x: 0, y: 1})
    expect(checked.slice(0, 3)).to.deep.equal([[1, 1], [0, 0], [0, 1]])
  })

  it('keeps bound quantifiers as constants (property-based)', () => {
    fc.prop(
      fc.integer(-100, 100),
      value => {
        const scenario = fc.scenario()
          .forall('x', fc.integer(-100, 100))
          .then(({x}) => x >= -100 && x <= 100)
          .buildScenario()

        const executableScenario = fc.createExecutableScenario(scenario)
        const boundValues = {x: {value, original: value}}
        const partial = buildPartialExecutableScenario(executableScenario, 'x', boundValues)

        const sampler = new fc.RandomSampler()
        const samples = partial.quantifiers[0]?.sample(sampler, 3) ?? []

        return partial.searchSpaceSize === 1 && samples.every(p => p.value === value)
      }
    ).assert()
  })

  it('keeps experimental pattern shrinking opt-in and scoped to its check', () => {
    const observed: boolean[] = []
    const observe = () => {
      observed.push(FilteredArbitrary.ENABLE_PATTERN_RECOGNITION)
      return true
    }

    fc.scenario().then(observe).check().assertSatisfiable()
    fc.scenario()
      .config(fc.strategy().withPatternShrinking().defaultStrategy())
      .then(() => {
        observe()
        fc.scenario().then(observe).check().assertSatisfiable()
        return observe()
      })
      .check()
      .assertSatisfiable()

    expect(observed).to.deep.equal([false, true, false, true])
    expect(FilteredArbitrary.ENABLE_PATTERN_RECOGNITION).to.equal(false)
  })

  it('shrinks through a sparse filter whose smaller corner cases are all rejected', () => {
    const arbitrary = fc.integer(0, 100).filter(x => x === 13 || x === 80)
    const scenario = fc.scenario()
      .config(fc.strategy().withSampleSize(1).withShrinking(1)
        .withRandomGenerator(() => {
          const draws = [0.8, 0.1, 13.5 / 40]
          return () => draws.shift() ?? 0
        }, 42))
      .forall('x', arbitrary)
      .then(({x}) => x < 13)

    const result = scenario.check({seed: 42})
    expect(result.outcome).to.equal('counterexample')
    expect(result.example).to.deep.equal({x: 13})
    expect(scenario.check({seed: result.seed}).example).to.deep.equal(result.example)
  })

  it('bounds rejection sampling when the filter accepts no smaller candidates', () => {
    let draws = 0
    const arbitrary = fc.integer(0, 1000).filter(x => {
      draws++
      return x === 1000
    })
    const smaller = arbitrary.shrink({value: 1000, original: 1000})
    draws = 0

    expect(smaller.pick(() => 0)).to.equal(undefined)
    expect(draws).to.equal(128)
  })

  it('prioritizes an observed boundary while retaining an isolated smaller candidate', () => {
    const arbitrary = fc.integer(0, 100).filter(x => x === 1 || x >= 50)
    FilteredArbitrary.ENABLE_PATTERN_RECOGNITION = true
    try {
      const observations = [0.49, 0.50, 0.51, 0.52, 0.53, 0.54]
      arbitrary.sample(5, () => observations.shift() ?? 0.54)

      const smaller = arbitrary.shrink({value: 80, original: 80})
      expect(smaller.pick(() => 0.1)?.value).to.equal(50)
      const draws = [0.1, 1.5 / 40]
      expect(smaller.pick(() => draws.shift() ?? 0)?.value).to.equal(1)
    } finally {
      FilteredArbitrary.ENABLE_PATTERN_RECOGNITION = false
    }
  })

  it('uses the underlying integer ordering for filtered negative values', () => {
    const arbitrary = fc.integer(-100, 0).filter(x => x > -80)
    const initial = {value: -30, original: -30}
    expect(arbitrary.isShrunken({value: -79, original: -79}, initial)).to.equal(false)
    expect(arbitrary.isShrunken({value: -29, original: -29}, initial)).to.equal(true)
  })
})
