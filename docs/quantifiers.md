# Universal and existential quantifiers

`forall(name, arbitrary)` asks whether the property holds for every value of that binding. `exists(name, arbitrary)` asks whether some value makes the rest of the property hold. The order of the clauses determines which choices can vary.

## Quantifier order

The first property asks for one capacity that covers every request. The second lets capacity vary with the request. Both use finite domains and can be decided exactly.

```typescript
import * as fc from 'fluent-check'

const oneCapacity = fc.scenario()
  .config(fc.strategy().withExhaustive())
  .exists('capacity', fc.integer(1, 3))
  .forall('request', fc.integer(1, 3))
  .then(({capacity, request}) => capacity >= request)
  .check()

oneCapacity.assertComplete()
oneCapacity.assertExample({capacity: 3})

const capacityPerRequest = fc.scenario()
  .config(fc.strategy().withExhaustive())
  .forall('request', fc.integer(1, 3))
  .exists('capacity', fc.integer(1, 3))
  .then(({capacity, request}) => capacity === request)
  .check()

capacityPerRequest.assertComplete()
capacityPerRequest.assertSatisfiable()
```

A capacity arbitrary in either chain is supplied when declaring the scenario. The dependent domain and constraint solvers in the scheduler study are separate research prototypes. [Scheduler experiment](research/quantified-scheduling.md#dependent-schedule-domains)

## Sampling and exact decisions

The default strategy samples inputs. A sampled universal run looks for a concrete counterexample, while a sampled existential search looks for a witness. A search that runs out of work before finding a witness can be `exhausted`. A sampled pass or witness describes the sampled run.

Use `withExhaustive()` to enumerate supported domains in declaration order. Empty universal domains succeed and empty existential domains fail within their branch. A mixed exact decision can be `proven-pass` or `proven-fail`. A concrete failing assignment in a universal scenario is a `counterexample`. An exact search that cannot decide because of a budget, discarded cases, or a domain without enumeration returns `exhausted`. [Supported domains and limits](customizable-strategies.md#finite-domain-search)

## Result reporting

Inspect `result.evidence.kind` before reading the bindings. A counterexample contains all quantified inputs. A mixed proof can expose only the leading bindings that decide the property. For example, when the leading clause is `forall('request', ...)` and the suffix asks for an existential capacity, a refutation may contain just the failing request.

Use `assertComplete()` when an inconclusive search should fail the test and `assertNotSatisfiable()` to require an established refutation. Recheck a saved assignment or exact proof prefix with `replay()`. [Result and replay contract](reporting.md#replaying-a-quantified-result)

For comparisons with ScalaCheck, Hypothesis, and other tools, see the [library comparison](fluentcheck-comparison.md). The [existential-quantifier study](evidence/README.md#4-existential-quantifier-study) records historical witness-detection experiments.
