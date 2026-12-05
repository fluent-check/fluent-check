# Fluent, Type-Safe API

FluentCheck infers named inputs from your generators and derived values from your setup. Each property callback sees the types of the bindings that have been declared.

```typescript
import * as fc from 'fluent-check'

const savedNames = new Map<number, string>()

fc.scenario()
  .forall('user', fc.record({ id: fc.integer(), name: fc.string(1, 20) }))
  .given('normalized', ({user}) => ({ ...user, name: user.name.trim().toLowerCase() }))
  .classify(({user}) => user.name.trim() === '', 'empty name')
  .when(({normalized}) => { savedNames.set(normalized.id, normalized.name) })
  .then(({normalized}) => savedNames.get(normalized.id) === normalized.name)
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
```typescript
type User = {id: number; name: string}
type Assertion = (context: {user: User; normalized: User}) => boolean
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
- `checkCoverage({confidence?})` – evaluate declared targets, report inconclusive targets, and throw on a confirmed miss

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
- `assertComplete(message?)`
- `assertExample(expected, message?)` for partial matches
- `assertCounterExample(expected, message?)` for matching a concrete counterexample

Results from a check record the seed and execution statistics. Label counts and detailed distributions appear when collected. Coverage entries are added by `checkCoverage()` when targets were declared.

Use `result.evidence.kind` to distinguish complete counterexamples, partial quantified proofs, and exhausted searches. Pass replayable evidence to the original scenario or shorthand property to recheck the branch. [Result and replay contract](reporting.md#replaying-a-quantified-result)

## Reusable properties

`fc.props` contains predicates such as `sorted`, `unique`, `roundtrips`, `commutes`, and `hasIdentity`. Compose them in a scenario or `prop()`. `fc.templates` provides standalone checks for common laws, including round trips, idempotence, commutativity, associativity, and identity.

```typescript
import * as fc from 'fluent-check'

fc.prop(fc.array(fc.integer()), values => fc.props.roundtrips(values, JSON.stringify, JSON.parse)).assert()
fc.templates.idempotent(fc.integer(), Math.abs).config(fc.strategies.fast).assert()
```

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
