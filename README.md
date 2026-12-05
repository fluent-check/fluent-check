# FluentCheck

A property-testing library for TypeScript. Generate test cases, search for counterexamples, and shrink failing inputs. Named `forall` and `exists` clauses let you express mixed quantifiers in one typed property. Finite-domain search can establish exact decisions and replay the branch that decided them.

## Installation

FluentCheck requires **Node.js 24 or later** and ships as an ES module. Build a tarball from the maintained `main` branch while the npm release is deferred.

```sh
git clone --branch main https://github.com/fluent-check/fluent-check.git
cd fluent-check
npm ci
npm pack
```

In the consuming project, run `npm install --save-dev --ignore-scripts /path/to/fluent-check-1.0.0.tgz` using the filename printed by `npm pack`. The tarball includes compiled JavaScript and TypeScript declarations. CI checks it in a separate project on Node.js 24 and 26. [Package verification and release workflow](docs/actions.md)

## Write a property

`prop()` infers positional arguments from arbitraries and fixed primitives. Use `constant()` to bind an object, array, or function as a fixed value.

```typescript
import * as fc from 'fluent-check'

fc.prop(fc.integer(0, 12), 'a', (count, letter) => letter.repeat(count).length === count).assert()
```

Use a scenario for named bindings, setup, or mixed quantifiers. TypeScript infers both the generated input and the derived value.

```typescript
import * as fc from 'fluent-check'

const result = fc.scenario()
  .forall('input', fc.array(fc.integer(-100, 100)))
  .given('sorted', ({input}) => input.toSorted((a, b) => a - b))
  .then(({input, sorted}) =>
    fc.props.sorted(sorted) &&
    JSON.stringify(sorted.toSorted()) === JSON.stringify(input.toSorted())
  )
  .check({seed: 42})

result.assertComplete()
result.assertSatisfiable()
```

Ordinary checks draw samples. They stop at a counterexample or a search limit. For a completed sampled run, `sampled-pass` means the cases evaluated successfully. Use `assertComplete()` when budget exhaustion should fail the test. [Fluent API](docs/fluent-api.md) · [Result and assertion contract](docs/reporting.md)

## Decide and replay a finite property

This property asks whether every request has some capacity that can accommodate it. The exact runner finds that requests of size 3 refute the property over the specified capacity domain.

```typescript
import * as fc from 'fluent-check'

const check = fc.scenario()
  .config(fc.strategy().withExhaustive())
  .forall('request', fc.integer(0, 3))
  .exists('capacity', fc.integer(0, 2))
  .then(({request, capacity}) => capacity >= request)

const result = check.check()
result.assertNotSatisfiable()
const evidence = result.evidence

if (evidence.kind === 'proven-fail') {
  console.log(evidence.bindings) // { request: 3 }
  check.replay(evidence, {maxTests: 3}).assertNotSatisfiable()
}
```

`result.evidence` distinguishes a concrete counterexample, a sampled witness, an exact decision, and exhaustion. A concrete counterexample carries the full quantified assignment. An exact proof may carry only the decisive prefix, as above. Replay fixes the saved inputs, rebuilds setup, and checks the remaining quantifiers. Stable property code and domains make results reproducible. Use a seed to repeat sampled search and use evidence to recheck a specific branch. [Finite-domain search](docs/quantifiers.md) · [Evidence and replay](docs/reporting.md#replaying-a-quantified-result)

## Generators and checks

- **Arbitraries** include integers, booleans, reals, strings, dates, records, tuples, arrays, sets, and regex-based generators. Compose them with `map`, `filter`, `chain`, or unions. [Arbitrary guide](docs/composable-arbitraries.md)
- **Setup and preconditions** use `given` for derived values, `givenValue` for fixed fixtures, `when` for effects, and `pre` to discard an input during execution. [Given–When–Then](docs/given-when-then.md)
- **Property helpers** such as `fc.props.sorted` and `fc.props.roundtrips` compose inside a predicate. The `fc.templates` variants build standalone checks for common laws. [Property helpers and templates](docs/fluent-api.md#reusable-properties)
- **Shrinking and search strategies** control sampling, corner cases, the evaluation budget, and minimization. Shrinking searches for simpler failures within its budget. [Strategies](docs/customizable-strategies.md) · [Shrinking](docs/smart-shrinking.md)
- **Statistics** include labels, coverage, events, and numeric targets. Independent universal draws support the confidence and coverage APIs. Coverage can be met, missed, or inconclusive. [Classification and coverage](docs/test-case-classification.md) · [Statistical contract](docs/statistical-confidence.md)

## Documentation and development

- [Documentation index](docs/README.md)
- [Comparison with other property-testing libraries](docs/fluentcheck-comparison.md)
- [Roadmap](docs/roadmap.md)
- [Scheduler proof, replay, and dependent-domain prototypes](docs/research/quantified-scheduling.md)
- [Contributing and verification commands](CONTRIBUTING.md)

FluentCheck was inspired by [fast-check](https://github.com/dubzzz/fast-check), [QuickCheck](https://hackage.haskell.org/package/QuickCheck), and [ScalaCheck](https://www.scalacheck.org/).

## License

[MIT](LICENSE)
