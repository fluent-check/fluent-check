# Given-When-Then Pattern Support

FluentCheck bakes the BDD-style Given-When-Then flow into its fluent API. Each phase feeds the next with a strongly-typed context, so complex scenarios stay readable and safe.

```typescript
import * as fc from 'fluent-check'

const accounts = new Map<string, string>()

fc.scenario()
  .forall('username', fc.string(3, 20))
  .forall('password', fc.string(8, 30))
  .given('user', ({username, password}) => ({ username, password }))
  .when(({user}) => { accounts.set(user.username, user.password) })
  .then(({user}) => accounts.get(user.username) === user.password)
  .and(({user}) => accounts.has(user.username))
  .check()
  .assertSatisfiable()
```

## Phases

- **Given** (`given(name, factoryOrValue)`) adds derived values or constants to the context. Use `givenValue` for a function as a fixed fixture and `.and(...)` to chain more givens.
- **When** (`when(fn)`) runs setup or side effects before assertions. `.and(...)` chains additional actions.
- **Then** (`then(fn)`) performs the property check. `.and(...)` allows multiple assertions.

Setup and assertions see the bindings available at their position in the chain. Classification and coverage see quantified inputs before setup runs. Keep effects local to a case when possible, since shrinking and replay can run setup again.

## Practical Patterns

- Compute reusable helpers with `given` instead of recalculating inside `then`.
- Keep assertions pure inside `then`; push setup into `given`/`when`.
- Combine with `classify`, `label`, `collect`, or `cover` to understand and enforce what each scenario hits.
- Add derived fields with `given(...)` and transform generated values with `Arbitrary.map()`.

## Preconditions

Skip invalid cases inside `then` using `fc.pre(...)`:

```typescript
fc.scenario()
  .forall('divisor', fc.integer(-5, 5))
  .forall('dividend', fc.integer(-100, 100))
  .then(({dividend, divisor}) => {
    fc.pre(divisor !== 0, 'division by zero')
    return Math.trunc(dividend / divisor) * divisor + (dividend % divisor) === dividend
  })
  .check()
```

Preconditions increment the `skipped` count on `FluentResult`, and classified labels still include discarded cases.
