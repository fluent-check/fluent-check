# Fluent, Type-Safe API

FluentCheck infers named inputs from your generators and derived values from your setup. Each property callback sees the types of the bindings that have been declared.

```typescript
import * as fc from 'fluent-check'

fc.scenario()
  .forall('user', fc.record({ id: fc.integer(), name: fc.string(1, 20) }))
  .given('normalized', ({user}) => ({ ...user, name: user.name.trim().toLowerCase() }))
  .classify(({user}) => user.name.trim() === '', 'empty name')
  .when(({normalized}) => save(normalized)) // side effects allowed
  .then(({normalized}) => fetch(normalized.id).name === normalized.name)
  .check()
  .assertSatisfiable()
```

## How Type Flow Works

The generic parameters on `FluentCheck` accumulate the scenario context:

1. `forall` / `exists` add named arbitraries (e.g., `user: { id: number; name: string }`)
2. `given` adds the return value of a factory or a constant fixture. Use `givenValue` to bind a callable directly.
3. `when` uses the current context to run setup effects
4. `then` receives the full record and must return a boolean

TypeScript infers the combined record for the `then` callback.
```ts
(context: { user: { id: number; name: string }, normalized: { id: number; name: string } }) => boolean
```

Reusing a literal name such as `user` produces a type error. A generator's `filter` or `suchThat` carries a type predicate through to the property callbacks. [Chained type inference](chained-type-inference.md)

## Core Operations

- `fc.scenario()` – create a fluent scenario builder
- `fc.prop(...inputs, predicate)` – infer positional arguments from arbitraries and fixed primitive values
- `config(strategyFactory)` – attach a `FluentStrategyFactory` (sample size, shrinking, verbosity, RNG, detailed stats)
- `withGenerator(builder, seed?)` – override the RNG used for sampling
- `check(options?)` – run the scenario and return `FluentResult`
- `replay(evidence, options?)` – evaluate a saved quantified branch or assignment
- `checkWithConfidence(level, options?)` – run with confidence-based early termination and return `FluentResult`
- `checkCoverage({ confidence? })` – run, verify all `cover`/`coverTable` targets, and throw on failure

Pass a primitive directly to fix that positional input. It behaves like a singleton arbitrary and appears in counterexamples and replay. Use `constant(value)` for a fixed record, array, or function.

```typescript
fc.prop(2, 'a', (times, letter) => letter.repeat(times) === 'aa').assert()
fc.prop(fc.integer(0, 12), 'a', (times, letter) => letter.repeat(times).length === times).assert()
```

## Classification and Coverage

Classification and coverage callbacks read quantified inputs. They run before setup and count discarded cases too. Compute a category directly from its input or map the generator to include the field you need.

- `classify(predicate, label)` – count a label when the predicate is true
- `label(fn)` – derive one label string per test
- `collect(fn)` – bucket numeric/string values as labels
- `cover(percentage, predicate, label)` – enforce a minimum percentage at a chosen confidence level
- `coverTable(name, categories, getCategory)` – enforce multiple category targets at once

Label counts and coverage verification results are part of `FluentResult.statistics`.

## Results and Assertions

`FluentResult` offers fluent assertions:

- `assertSatisfiable(message?)`
- `assertNotSatisfiable(message?)`
- `assertExample(expected, message?)` for partial matches

Every result includes the seed used, classification/coverage stats, and optional detailed statistics when `withDetailedStatistics()` is enabled on the strategy.

Use `result.evidence.kind` to distinguish complete counterexamples, partial quantified proofs, and exhausted searches. Pass replayable evidence to the original scenario or shorthand property to recheck the branch. [Result and replay contract](reporting.md#replaying-a-quantified-result)

## Building Scenarios Explicitly

Call `.buildScenario()` to inspect the immutable AST that will be executed. This is useful for tooling and debugging:

```typescript
const scenario = fc.scenario()
  .forall('x', fc.integer())
  .exists('y', fc.integer())
  .then(({x, y}) => x + y === y + x)
  .buildScenario()

console.log(scenario.quantifiers.length) // 2
console.log(scenario.hasExistential)     // true
```

The scenario AST powers both `check()` and `checkCoverage()`, ensuring the same structure is used for execution and reporting.
