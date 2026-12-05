# Composable arbitraries

An arbitrary supplies values, an estimate of its size, and any supported corner cases, shrinking, or exact enumeration. Pass an arbitrary to `forall`, `exists`, or `prop()`.

| Inputs | Factories |
| --- | --- |
| Numbers and booleans | `integer`, `real`, `nat`, `boolean`, `positiveInt`, `negativeInt`, `nonZeroInt`, `byte` |
| Text and patterns | `char`, `string`, `ascii`, `unicode`, `hex`, `base64`, `regex`, `patterns` |
| Collections and records | `array`, `set`, `tuple`, `record`, `pair`, `nonEmptyArray` |
| Dates and durations | `date`, `time`, `datetime`, `duration` |
| Choices and fixtures | `oneof`, `union`, `constant`, `empty`, `nullable`, `optional` |

Use `oneof([value1, value2])` for a set of literal values and `union(arbitrary1, arbitrary2)` to combine generators. `constant(value)` produces the same supplied value for each pick.

## Mapping and composition

Use `map` to transform generated values and `record` or `tuple` to retain the shape of multiple related inputs.

```typescript
import * as fc from 'fluent-check'

const user = fc.record({
  id: fc.integer(1, 1000),
  name: fc.nonEmptyString(20),
  role: fc.oneof(['reader', 'editor'])
})

const positiveEven = fc.integer(1, 100).map(value => value * 2)
fc.prop(user, positiveEven, ({name}, value) => name.length > 0 && value % 2 === 0).assert()
```

The full safe-integer range consumes more random bits than a single 32-bit draw. Wide integer picks combine two draws from the seeded generator and reject out-of-range candidates. [Wide-range validation](roadmap.md#8-cover-the-full-support-of-wide-integer-ranges)

## Filtering

Use `filter` or `suchThat` to restrict what a generator produces. A TypeScript type predicate narrows the type seen by later callbacks.

```typescript
import * as fc from 'fluent-check'

const ready = fc.oneof([null, 'ready']).filter(value => value !== null)
fc.prop(ready, value => value.length > 0).assert()
```

A filter starts with up to ten observations for its estimate. A random pick allows up to 2,048 predicate evaluations across nested filters, and a shrink pick allows up to 128. A pick can return `undefined` when it runs out of eligible candidates within its limit. Filter estimates used during a check start from the initial state. Prefer constructing a narrow domain directly when you know its allowed values. [Filter budget results](roadmap.md#6-bound-rejection-sampling-and-make-replay-reliable)

## Chaining

Use `chain` to choose another generator from a previously generated value. The example fixes the array length using the first draw.

```typescript
import * as fc from 'fluent-check'

const bounded = fc.integer(1, 5).chain(length => fc.array(fc.byte(), length, length))
fc.prop(bounded, values => values.length >= 1 && values.length <= 5).assert()
```

The chain is one arbitrary. An exact mixed-quantifier scenario needs an enumerable domain for each binding. [Finite-domain support](customizable-strategies.md#finite-domain-search)

## Exact enumeration and sizes

The exact runner consumes `enumerate()`, a restartable iterable of picks. Integer ranges, booleans, constants, `oneof`, mapped enumerable domains, empty domains, and enumerable unions, tuples, or records provide this capability. Arrays, sets, filters, chains, and real ranges with distinct endpoints are sampled generators. The `size()` metadata helps sampling and may be estimated. It also does not certify that a generator enumerates every distinct output. Mapping can produce duplicates.

## Text, patterns, and dates

```typescript
import * as fc from 'fluent-check'

fc.prop(fc.regex(/\d{3}-\d{4}/), text => /^\d{3}-\d{4}$/.test(text)).assert()
fc.prop(fc.time(), value => value.hour >= 0 && value.hour < 24).assert()
fc.prop(fc.duration(), value => fc.timeToMilliseconds(value) >= 0).assert()
```

`regex()` builds generators from a limited pattern parser with bounded repetitions. Validate the generated values against the pattern your test requires. `patterns.email()`, `patterns.uuid()`, `patterns.url()`, and `patterns.ipv4()` generate representative inputs for those formats. [Regex design and limitations](regex-design.md)

## Creating an arbitrary

For custom behavior, extend the exported `Arbitrary` class. Implement `size()`, `pick(generator)`, and `canGenerate(pick)`. `pick()` returns a pick record with its `value` or `undefined` when it produces no value. Implement `cornerCases()`, shrinking, or `enumerate()` when your domain supports them. Use the supplied RNG in generation, and preserve the origin of a transformed pick when shrinking relies on it. [Arbitrary implementation](../src/arbitraries/Arbitrary.ts) · [Corner cases](corner-case-prioritization.md) · [Shrinking](smart-shrinking.md)
