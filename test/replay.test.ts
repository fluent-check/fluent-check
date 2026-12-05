import {expect} from 'chai'
import {describe, it} from 'mocha'
import * as fc from '../src/index.js'

describe('Quantified evidence and replay', () => {
  it('rechecks only the refuting branch under its original suffix quantifier and budget', () => {
    const seen: [number, number][] = []
    const check = fc.scenario().config(fc.strategy().withExhaustive())
      .forall('request', fc.integer(0, 3))
      .given('required', ({request}) => request + 1)
      .exists('capacity', fc.integer(0, 2))
      .then(({request, required, capacity}) => {
        seen.push([request, capacity])
        return required === capacity
      })
    const evidence = check.check().evidence
    expect(evidence).to.deep.equal({kind: 'proven-fail', bindings: {request: 2}})
    if (evidence.kind !== 'proven-fail') throw new Error('Expected a refutation')

    seen.length = 0
    const replay = check.replay(evidence, {maxTests: 3})
    expect(replay.evidence).to.deep.equal(evidence)
    expect(seen).to.deep.equal([[2, 0], [2, 1], [2, 2]])
    expect(replay.statistics.testsRun).to.equal(3)

    seen.length = 0
    const limited = check.replay(evidence, {maxTests: 1})
    expect(limited.evidence).to.deep.equal({
      kind: 'exhausted', reason: 'budget-exhausted',
      detail: {kind: 'limit', resource: 'binding-visits', maximum: 2}
    })
    expect(seen).to.deep.equal([[2, 0]])
  })

  it('rechecks a witness prefix rather than reusing its previous truth value', () => {
    const check = fc.scenario().config(fc.strategy().withExhaustive())
      .exists('capacity', fc.integer(0, 2))
      .forall('job', fc.integer(0, 2))
      .then(({capacity, job}) => capacity >= job)
    const evidence = check.check().evidence
    expect(evidence).to.deep.equal({kind: 'proven-pass', bindings: {capacity: 2}})
    if (evidence.kind !== 'proven-pass') throw new Error('Expected a proof')

    expect(check.replay(evidence).statistics.testsRun).to.equal(3)
    expect(check.and(() => false).replay(evidence).outcome).to.equal('proven-fail')
  })

  it('replays a sampled assignment and recomputes derived values', () => {
    let calls = 0
    const check = fc.scenario().config(fc.strategy().withSampleSize(1))
      .withGenerator(() => () => 0.75)
      .forall('fraction', fc.real(0, 1))
      .givenValue('threshold', (fraction: number) => fraction / 2)
      .given('allowed', ({fraction, threshold}) => {
        calls++
        return threshold(fraction)
      })
      .then(({fraction, allowed}) => fraction <= allowed)
    const result = check.check()
    const evidence = result.evidence
    expect(evidence).to.deep.equal({kind: 'counterexample', bindings: {fraction: 0.75}})
    if (evidence.kind !== 'counterexample') throw new Error('Expected a counterexample')

    result.example.fraction = 0
    expect(result.evidence).to.deep.equal(evidence)
    expect(check.replay(evidence, {maxTests: 0}).outcome).to.equal('exhausted')
    expect(calls).to.equal(1)
    expect(check.replay(evidence).evidence).to.deep.equal(evidence)
    expect(calls).to.equal(2)
  })

  it('identifies the unsupported suffix binding and rejects invalid replay prefixes', () => {
    let evaluations = 0
    const check = fc.scenario().forall('request', fc.integer(0, 2)).exists('ratio', fc.real(0, 1))
      .then(() => { evaluations++; return true })
    const result = check.replay({kind: 'proven-fail', bindings: {request: 1}})
    expect(result.evidence).to.deep.equal({
      kind: 'exhausted', reason: 'non-enumerable-domain', detail: {kind: 'unsupported-binding', name: 'ratio'}
    })
    expect(() => result.assertComplete()).to.throw('binding "ratio"')
    expect(() => check.replay({kind: 'proven-fail', bindings: {ratio: 0}})).to.throw('leading prefix')
    expect(() => check.replay({kind: 'proven-pass', bindings: {request: 1}})).to.throw('leading exists prefix')
    const replayFromJson = (json: string) => check.replay(JSON.parse(json) as fc.FluentReplayEvidence<never>)
    expect(() => replayFromJson('{"kind":"counterexample","bindings":{"request":1}}')).to.throw('all quantified')
    expect(() => replayFromJson('{"kind":"sampled-pass","bindings":{}}')).to.throw('counterexample or exact decision')
    expect(() => replayFromJson('{"kind":"proven-fail","bindings":2}')).to.throw('bindings must be an object')
    expect(evaluations).to.equal(0)
  })

  it('keeps a bound undefined value distinct from a missing binding', () => {
    const check = fc.scenario().forall('__proto__', fc.constant(undefined)).then(() => false)
    const evidence = check.check().evidence
    expect(evidence.kind).to.equal('counterexample')
    if (evidence.kind !== 'counterexample') throw new Error('Expected a counterexample')
    expect(Object.hasOwn(evidence.bindings, '__proto__')).to.equal(true)
    expect(check.replay(evidence).outcome).to.equal('counterexample')
  })

  it('accepts check options on positional properties and returns named evidence', () => {
    const property = fc.prop(fc.constant(2), fc.constant('a'), (n, s) => n <= s.length)
    const result = property.check({seed: 42})
    expect(result.seed).to.equal(42)
    expect(result.evidence).to.deep.equal({kind: 'counterexample', bindings: {arg0: 2, arg1: 'a'}})
    if (result.evidence.kind !== 'counterexample') throw new Error('Expected a counterexample')
    expect(property.replay(result.evidence).evidence).to.deep.equal(result.evidence)
  })

  it('reports a predicate limit separately from the binding-visit limit', () => {
    const result = fc.scenario().config(fc.strategy().withExhaustive().withSampleSize(2))
      .forall('x', fc.constant(0)).forall('y', fc.integer(0, 3)).then(() => true).check()
    expect(result.evidence).to.deep.equal({
      kind: 'exhausted', reason: 'budget-exhausted',
      detail: {kind: 'limit', resource: 'predicate-evaluations', maximum: 2}
    })
  })
})
