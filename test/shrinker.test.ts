import {describe, it} from 'mocha'
import {expect} from 'chai'
import * as fc from '../src/index.js'
import {FilteredArbitrary} from '../src/arbitraries/FilteredArbitrary.js'
import {buildPartialExecutableScenario} from '../src/strategies/Shrinker.js'

describe('PerArbitraryShrinker', () => {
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
})
