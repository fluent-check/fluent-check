/* eslint-disable @typescript-eslint/no-unused-vars */
import {integer, oneof, scenario, strategy, type FluentEvidence} from '../../src/index.js'
import type {Equal, Expect} from './test-utils.types.js'

const requestInput = oneof([null, {cost: 1}, {cost: 2}]).filter(value => value !== null)
const anotherInput = requestInput.suchThat(value => value.cost === 2)
type _Narrowed = Expect<Equal<NonNullable<ReturnType<typeof anotherInput.pick>>['value'], {readonly cost: 2}>>
type _Size = Expect<Equal<ReturnType<typeof anotherInput.size>['type'], 'estimated'>>

const check = scenario()
  .config(strategy().withExhaustive())
  .forall('request', requestInput)
  .givenValue('format', (n: number) => n.toFixed())
  .and('label', ({format, request}) => format(request.cost))
  .exists('capacity', integer(0, 2))
  .when(({label}) => { label.toUpperCase() })
  .then(({label, request, capacity}) => label.length > 0 && request.cost <= capacity)
  .and(({capacity}) => capacity >= 0)

const result = check.check()
const evidence = result.evidence
type Inputs = {request: {readonly cost: 1} | {readonly cost: 2}, capacity: number}
type _Evidence = Expect<Equal<typeof evidence, FluentEvidence<Inputs>>>

if (evidence.kind === 'proven-fail') {
  evidence.bindings.request?.cost.toFixed()
  // @ts-expect-error A leading mixed proof may omit this binding.
  evidence.bindings.capacity.toFixed()
  // @ts-expect-error Given clauses are recomputed during replay.
  evidence.bindings.label
  check.replay(evidence, {maxTests: 8})
}
if (evidence.kind === 'counterexample') {
  evidence.bindings.capacity.toFixed()
  // @ts-expect-error Functions bound by givenValue are derived values.
  evidence.bindings.format
  check.replay(evidence)
}
if (evidence.kind === 'exhausted') {
  // @ts-expect-error Exhaustion cannot serve as replay evidence.
  check.replay(evidence)
}

// @ts-expect-error A concrete assignment contains every quantified name.
check.replay({kind: 'counterexample', bindings: {request: {cost: 1}}})
// @ts-expect-error Input values follow the inferred arbitrary type.
check.replay({kind: 'proven-fail', bindings: {capacity: '2'}})
// @ts-expect-error Names bind once, including names that came from a given.
check.forall('label', integer())

const numbers = scenario().forall('x', integer())
// @ts-expect-error A function passed to given is a factory and must accept the current context.
numbers.given('value', ({missing}: {missing: number}) => missing)
// @ts-expect-error The same factory rule applies to a given's and method.
numbers.given('label', 'a').and('value', ({missing}: {missing: number}) => missing)

numbers.givenValue('format', (n: number) => n.toFixed()).then(({format, x}) => format(x) !== '')

const statistics = numbers.given('formatted', ({x}) => x.toFixed())
  .classify(({x}) => x > 0, 'positive')
  .label(({x}) => x.toString())
  .collect(({x}) => x)
  .cover(10, ({x}) => x >= 0, 'non-negative')
  .coverTable('sign', {negative: 10}, ({x}) => x < 0 ? 'negative' : 'other')

// @ts-expect-error Classification runs before given computes the derived name.
statistics.classify(({formatted}) => formatted.length > 0, 'formatted')
// @ts-expect-error Labels observe the same quantified inputs.
statistics.label(({formatted}) => formatted)
// @ts-expect-error Collection observes the same quantified inputs.
statistics.collect(({formatted}) => formatted)
// @ts-expect-error Coverage observes the same quantified inputs, including on discarded cases.
statistics.cover(5, ({formatted}) => formatted.length > 0, 'formatted')
// @ts-expect-error Tabular coverage observes the same quantified inputs.
statistics.coverTable('format', {}, ({formatted}) => formatted)
