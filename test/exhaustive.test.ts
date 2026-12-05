import {describe, it} from 'mocha'
import {expect} from 'chai'
import * as fc from '../src/index.js'

describe('Exhaustive exploration', () => {
  it('agrees with truth-table reduction for all three-binding quantifier orders', () => {
    const bit = fc.boolean()
    for (let order = 0; order < 8; order++) {
      const exists = [4, 2, 1].map(bit => (order & bit) !== 0)
      const start = fc.scenario().config(fc.strategy().withExhaustive().withSampleSize(8))
      const first = exists[0] === true ? start.exists('a', bit) : start.forall('a', bit)
      const second = exists[1] === true ? first.exists('b', bit) : first.forall('b', bit)
      const third = exists[2] === true ? second.exists('c', bit) : second.forall('c', bit)
      for (let table = 0; table < 256; table++) {
        const truth = Array.from({length: 8}, (_, entry) => (table & (1 << entry)) !== 0)
        const reduced = exists.toReversed().reduce((values, existential) => values.flatMap((value, index) =>
          index % 2 === 0 ? [existential ? value || values[index + 1] === true : value && values[index + 1] === true]
            : []), truth)
        const result = third.then(({a, b, c}) => truth[4 * Number(a) + 2 * Number(b) + Number(c)] === true).check()
        expect(result.completion, `order ${order}, table ${table}`).to.equal('complete')
        expect(result.satisfiable, `order ${order}, table ${table}`).to.equal(reduced[0])
      }
    }
  })

  it('keeps a budget-limited negative search inconclusive', () => {
    const start = fc.scenario().config(fc.strategy().withSampleSize(1).withExhaustive())
    const witness = start.exists('x', fc.integer(0, 1)).then(({x}) => x === 1).check()
    const universal = start.forall('x', fc.integer(0, 1)).then(({x}) => x === 0).check()
    for (const result of [witness, universal]) {
      expect(result.outcome).to.equal('exhausted')
      expect(result.reason).to.equal('budget-exhausted')
      expect(result.statistics.testsRun).to.equal(1)
      expect(() => result.assertSatisfiable()).to.throw('Search budget exhausted')
      expect(() => result.assertNotSatisfiable()).to.throw('Search budget exhausted')
    }
  })

  it('reports proof without inventing a counterexample for a refuted existential', () => {
    const result = fc.scenario().config(fc.strategy().withExhaustive())
      .exists('x', fc.integer(0, 1)).then(({x}) => x === 2).check({seed: 2})
    result.assertNotSatisfiable()
    expect(result.outcome).to.equal('proven-fail')
    expect(result.statistics.testsRun).to.equal(2)
    expect(result.statistics.testsPassed).to.equal(0)
    expect(result.statistics.confidence).to.equal(undefined)
    expect(() => result.assertCounterExample({})).to.throw('no single counterexample')
  })

  it('returns and replays the leading existential witness for a mixed proof', () => {
    const scenario = fc.scenario().config(fc.strategy().withExhaustive())
      .exists('a', fc.integer(0, 2)).forall('b', fc.integer(0, 2)).then(({a, b}) => a >= b)
    const result = scenario.check({seed: 42})
    expect(result.outcome).to.equal('proven-pass')
    expect(result.example).to.deep.equal({a: 2})
    expect(scenario.check({seed: result.seed}).example).to.deep.equal(result.example)
  })

  it('reports the universal prefix for an exactly refuted mixed formula', () => {
    const result = fc.scenario().config(fc.strategy().withExhaustive())
      .forall('x', fc.integer(0, 1)).exists('y', fc.constant(0)).then(({x, y}) => x === y).check()
    expect(result.outcome).to.equal('proven-fail')
    expect(result.example).to.deep.equal({x: 1})
    expect(() => fc.expect(result)).to.throw('Failing universal bindings: {"x":1}')
  })

  it('enumerates explicit values including undefined and refuses size-only estimates', () => {
    const start = fc.scenario().config(fc.strategy().withExhaustive())
    start.exists('value', fc.oneof([undefined, 'x'])).then(({value}) => value === undefined)
      .check().assertExample({value: undefined})
    const result = start.forall('value', fc.real(0, 0.25)).then(() => true).check()
    expect(result.reason).to.equal('non-enumerable-domain')
  })

  it('handles empty and discarded domains without inventing evaluations', () => {
    const start = fc.scenario().config(fc.strategy().withExhaustive())
    const universal = start.forall('value', fc.empty()).then(() => false).check()
    expect(universal.outcome).to.equal('proven-pass')
    expect(universal.statistics.testsRun).to.equal(0)

    const discarded = start.forall('value', fc.boolean()).then(({value}) => { fc.pre(value); return true }).check()
    expect(discarded.outcome).to.equal('exhausted')
    expect(discarded.reason).to.equal('discarded-tests')
    expect(discarded.statistics.testsPassed).to.equal(1)
    expect(discarded.statistics.testsDiscarded).to.equal(1)
  })

  it('limits traversal work even when an empty inner domain produces no leaf evaluations', () => {
    const result = fc.scenario().config(fc.strategy().withExhaustive().withSampleSize(2))
      .exists('x', fc.integer()).exists('y', fc.empty()).then(() => true).check()
    expect(result.outcome).to.equal('exhausted')
    expect(result.reason).to.equal('budget-exhausted')
    expect(result.statistics.testsRun).to.equal(0)
  })
})
