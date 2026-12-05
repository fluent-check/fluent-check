# Corner case prioritization

Many arbitraries expose useful boundary inputs through `cornerCases()`. For integers these can include endpoints and zero. For arrays they depend on the allowed lengths and the element arbitrary. These picks target common boundaries. Each arbitrary defines its own set.

```typescript
import * as fc from 'fluent-check'

const cases = fc.integer(-10, 10).cornerCases().map(pick => pick.value)
console.log(cases) // the endpoints and zero
```

## Biased sampling

Ordinary checks with the default strategy use `withBias()`. The streaming tuple explorer prioritizes up to eight corner tuples before ordinary draws. It preserves the original picks for shrinking. `withoutReplacement()` deduplicates complete tuples in this path.

```typescript
import * as fc from 'fluent-check'

const result = fc.scenario()
  .config(fc.strategy().withSampleSize(20).withBias())
  .forall('divisor', fc.integer(-10, 10))
  .then(({divisor}) => Number.isFinite(1 / divisor))
  .check({seed: 42})

result.assertCounterExample({divisor: 0})
```

Nested and custom batch samplers use their own policies for injecting corners. If a particular combination must be checked, express it as a fixed input or use exact enumeration over the intended finite domain. Confidence and coverage checks on the independent universal runner draw from the arbitraries' `pick` distributions without injecting extra corners.

- [Sampling and exact search](customizable-strategies.md)
- [Independence requirements for statistical checks](statistical-confidence.md)
- [Corner-case study](evidence/README.md)
