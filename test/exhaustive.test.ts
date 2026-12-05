import {describe, it} from 'mocha'
import {expect} from 'chai'
import * as fc from '../src/index.js'
import type {ExactSize, FluentPick} from '../src/arbitraries/types.js'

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

  it('refuses a real range even when both endpoints are integers', () => {
    const real = fc.real(0, 2)
    expect(real.pick(() => 0.75)?.value).to.equal(1.5)
    expect(real.enumerate()).to.equal(undefined)
    expect(fc.tuple(fc.boolean(), real).enumerate()).to.equal(undefined)
    expect(fc.union(fc.constant(0), real).enumerate()).to.equal(undefined)
    const result = fc.scenario().config(fc.strategy().withExhaustive())
      .forall('value', real.map(x => ({x}))).then(({value}) => Number.isInteger(value.x)).check()
    expect(result).to.include({outcome: 'exhausted', reason: 'non-enumerable-domain'})
    expect(result.statistics.testsRun).to.equal(0)
  })

  it('enumerates structured domains in component order with restartable provenance', () => {
    const item = fc.record({
      key: fc.tuple(fc.oneof([undefined, 'id']), fc.integer(0, 1).map(x => x + 10)),
      available: fc.union(fc.constant(false), fc.constant(true))
    })
    const domain = item.enumerate()
    if (domain === undefined) throw new Error('Expected an enumerable record')
    const expected = [undefined, 'id'].flatMap(key => [10, 11].flatMap(id => [false, true].map(available => ({
      key: [key, id], available
    }))))

    const first = [...domain]
    expect(first.map(pick => pick.value)).to.deep.equal(expected)
    expect(first[0]?.original).to.deep.equal({key: [0, 0], available: false})
    expect(first.every(pick => item.canGenerate(pick))).to.equal(true)
    expect([...domain]).to.deep.equal(first)

    const start = fc.scenario().config(fc.strategy().withSampleSize(8).withExhaustive())
    const result = start.forall('item', item).then(({item}) => item.key[0] !== 'id' || item.key[1] !== 11).check()
    expect(result.outcome).to.equal('counterexample')
    expect(result.example.item).to.deep.equal({key: ['id', 11], available: false})
    expect(result.statistics.testsRun).to.equal(7)
  })

  it('closes every open component when a product search decides its first case', () => {
    let generated = 0
    let closed = 0
    class CountingRange extends fc.Arbitrary<number> {
      override size(): ExactSize { return {type: 'exact', value: 1_000_000} }
      override pick(generator: () => number) { return {value: Math.floor(generator() * 1_000_000)} }
      override canGenerate({value}: FluentPick<number>) { return value >= 0 && value < 1_000_000 }
      override enumerate() {
        const observe = () => { generated++ }
        return {
          *[Symbol.iterator]() {
            try {
              for (let value = 0; value < 1_000_000; value++) {
                observe()
                yield {value}
              }
            } finally { closed++ }
          }
        }
      }
    }

    const result = fc.scenario().config(fc.strategy().withSampleSize(1).withExhaustive())
      .forall('item', fc.tuple(new CountingRange(), new CountingRange())).then(() => false).check()
    expect(result).to.include({outcome: 'counterexample'})
    expect(result.statistics.testsRun).to.equal(1)
    expect(generated).to.equal(2)
    expect(closed).to.equal(2)
  })

  it('closes outer product components even when an inner iterator fails during cleanup', () => {
    const closed: string[] = []
    class ProductComponent extends fc.Arbitrary<number> {
      constructor(private readonly name: string) { super() }
      override size(): ExactSize { return {type: 'exact', value: 1} }
      override pick() { return {value: 0} }
      override canGenerate({value}: FluentPick<number>) { return value === 0 }
      override enumerate() {
        const {name} = this
        const close = () => {
          closed.push(name)
          if (name === 'inner') throw new Error('Inner iterator failed during cleanup')
        }
        return {
          *[Symbol.iterator]() {
            try {
              yield {value: 0}
            } finally {
              close()
            }
          }
        }
      }
    }
    const tuple = fc.tuple(new ProductComponent('outer'), new ProductComponent('inner'))
    const scenario = fc.scenario().config(fc.strategy().withExhaustive())
      .forall('tuple', tuple).then(() => false)
    expect(() => scenario.check()).to.throw('Inner iterator failed during cleanup')
    expect(closed).to.deep.equal(['inner', 'outer'])
  })

  it('keeps event counts scoped to each evaluation across nested exact checks', () => {
    const start = fc.scenario().config(fc.strategy().withExhaustive())
    const inner = start.exists('x', fc.constant(0)).then(() => { fc.event('inner'); return true })
    const outer = start.forall('x', fc.boolean()).exists('y', fc.boolean()).then(({x, y}) => {
      fc.event('outer')
      expect(inner.check().statistics.events).to.deep.equal({inner: 1})
      fc.event('outer')
      return x === y
    })
    const result = outer.check()
    expect(result.outcome).to.equal('proven-pass')
    expect(result.statistics.events).to.deep.equal({outer: 3})
  })

  it('keeps an explicitly declared prototype-named field in both sampled and enumerated records', () => {
    const item = fc.record({['__proto__']: fc.constant(undefined), value: fc.constant(42)})
    const enumerated = item.enumerate()
    if (enumerated === undefined) throw new Error('Expected an enumerable record')
    const picks = [item.pick(() => 0), ...enumerated]
    for (const pick of picks) {
      if (pick === undefined) throw new Error('Expected a record pick')
      expect(Object.hasOwn(pick.value, '__proto__')).to.equal(true)
      expect(Object.getPrototypeOf(pick.value)).to.equal(Object.prototype)
      expect(item.canGenerate(pick)).to.equal(true)
    }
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

  it('decides an empty inner domain without revisiting the outer domain', () => {
    let generated = 0
    const wide = fc.integer().map(value => { generated++; return value })
    generated = 0
    const result = fc.scenario().config(fc.strategy().withExhaustive().withSampleSize(2))
      .exists('x', wide).exists('y', fc.empty()).then(() => true).check()
    expect(result.outcome).to.equal('proven-fail')
    expect(result.statistics.testsRun).to.equal(0)
    expect(generated).to.equal(1)
    const vacuous = fc.scenario().config(fc.strategy().withExhaustive().withSampleSize(1))
      .exists('x', fc.integer(10, 20)).forall('y', fc.empty()).then(() => false).check()
    expect(vacuous.outcome).to.equal('proven-pass')
    expect(vacuous.example).to.deep.equal({x: 10})
  })
})
