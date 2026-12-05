# FluentCheck compared with other property-testing libraries

FluentCheck is a TypeScript property-testing library inspired by fast-check. A test describes a property, such as a sort preserving every element and its duplicates. Composable generators supply inputs. When the runner finds a failure, shrinking searches for a simpler counterexample and the result includes a seed for replay. Use `prop()` for straightforward properties or `scenario()` to name typed inputs and express setup, actions, assertions, and quantifiers. [Fluent API](fluent-api.md) · [Composable generators](composable-arbitraries.md) · [Shrinking](smart-shrinking.md)

FluentCheck's strongest distinction is **bounded quantified testing with typed replay evidence**. `withExhaustive()` evaluates declared finite domains in quantifier order and reports exhaustion when its budget runs out. The allocator pilot returned both a smaller failure and a feasible assignment. Confidence and coverage checks also have an independent sampling contract. [Finite-domain search](customizable-strategies.md#finite-domain-search) · [Evidence and replay](reporting.md#replaying-a-quantified-result) · [Measured results](roadmap.md#delivered-work-and-measurements)

The [advanced example ports](research/fast-check-ports.md) run a recursive search tree, a command-based music player, and an autocomplete race side by side. They compare verdicts on shared inputs, bounded proofs, and native sampling and replay.

## Where the libraries differ

| Library | Relevant capabilities and differences |
| --- | --- |
| **fast-check** | Written in TypeScript, with typed generators, shrinking, seed-and-path replay, and configurable `numRuns`. Its `statistics()` reports the distribution of generated inputs. `oneof()` uses equal branch weights by default and accepts explicit weights. It also provides command-based model testing and scheduling tools for testing races. [Source](https://github.com/dubzzz/fast-check) · [Runner](https://fast-check.dev/docs/api/interfaces/Parameters/) · [Statistics](https://fast-check.dev/docs/api/functions/statistics/) · [Combinators](https://fast-check.dev/docs/core-blocks/arbitraries/combiners/any/#oneof) · [Model-based testing](https://fast-check.dev/docs/advanced/model-based-testing/) · [Race testing](https://fast-check.dev/docs/advanced/race-conditions/) |
| **Hypothesis** | Python's `find()` searches for and shrinks an example satisfying a predicate. Its main runner can replay stored failures and use feedback from `target()` to guide generation. The example budget governs a search, with rules for cases such as exhausting a finite space. [Witness search](https://hypothesis.readthedocs.io/en/latest/_modules/hypothesis/core.html#find) · [Replay](https://hypothesis.readthedocs.io/en/latest/tutorial/replaying-failures.html) · [Targeted testing](https://hypothesis.readthedocs.io/en/latest/reference/api.html#hypothesis.target) · [Example counts](https://hypothesis.readthedocs.io/en/latest/explanation/test-case-count.html) |
| **Haskell QuickCheck** | `cover` and `coverTable` declare category frequencies. `checkCoverage` can keep sampling to decide whether the frequencies meet the requirements. FluentCheck uses fixed-budget independent draws and reports whether each target is met, missed, or inconclusive. [QuickCheck coverage](https://hackage-content.haskell.org/package/QuickCheck-2.16.0.0/docs/Test-QuickCheck.html#v:checkCoverage) · [FluentCheck coverage](statistical-confidence.md#coverage-targets) |
| **ScalaCheck** | Provides both `forAll` and `exists` as property combinators. FluentCheck exposes their nesting in one typed chain and stores the ordered quantifiers in a scenario that an explorer can inspect. [ScalaCheck implementation](https://raw.githubusercontent.com/typelevel/scalacheck/main/core/shared/src/main/scala/org/scalacheck/Prop.scala) · [FluentCheck scenario representation](../src/Scenario.ts) |

FluentCheck also exposes sampling, exploration, and shrinking strategies. Its `union()` weights branches by their reported sizes, and filtered generators estimate how many inputs survive a predicate. These choices affect which inputs a test sees. Overlapping branches and many-to-one mappings complicate distinct-size estimates, so the weights can diverge from the relative number of distinct values. The evidence harness also uses an internal explicit-weight generator. [Strategy configuration](customizable-strategies.md) · [Union implementation](../src/arbitraries/ArbitraryComposite.ts) · [Size estimation research](research/size-estimation/README.md)

## Observed behavior and limits

These probes were first run against the local source at `38bd86c` on December 5, 2026. The table records the historical nested-sampling comparison and the current outcomes. The code below runs the probes against the current checkout.

| Probe | Observed result |
| --- | --- |
| Mixed quantifiers over `{0, 1}` with the predicate `x === y` | `forall(x).exists(y)` passes because each `x` can have its own match. The sampled `exists(y).forall(x)` search exhausts without finding a common `y`. Exact search refutes that formula. The flat prototype passes the latter by testing pairs at the same sample index. [Nested explorer](../src/strategies/explorer/NestedLoopExplorer.ts) · [Flat prototype](../src/strategies/FlatExplorer.ts) |
| One draw to find `1` in `{0, 1}`, with the generator forced to draw `0` | The original result allowed `assertNotSatisfiable()` to succeed. The check now returns `outcome: 'exhausted'` with reason `no-witness`. The legacy boolean remains `false`, and both satisfiability assertions explain that the search ran out of evidence. [Outcome handling](../src/check/runCheck.ts) · [Public assertions](../src/FluentResult.ts) |
| Always-passing property, asking for 95% confidence that the pass rate exceeds 99.9% | `checkWithConfidence(0.95)` at the default 1,000-test budget reports an exhausted check with 63.23% confidence and `satisfiable: true`. A 4,000-test budget lets the runner reach the target at 3,000 draws. With `withMinConfidence(0.95)`, a 1,000-draw starting budget and a higher `maxIterations`, the runner reaches the target at 2,995 draws. [Confidence and budgets](statistical-confidence.md) |
| Property failing on exactly 1% of the integers in `1..100_000`, same 100 seeds and 4,000-test budget | With nested exploration, a target of 95% confidence that the pass rate exceeds 99.9% was reached in **0 of 100** runs with `x` alone and **65 of 100** with an additional quantified `y` ignored by the predicate. The first claimed result with `y` recorded 3,000 passing evaluations from just 48 distinct `x` values. The current default samples fresh tuples for this case. [Sampling implementation](../src/strategies/explorer/AbstractExplorer.ts) · [Sample-budget study](evidence/README.md#18-sample-budget-distribution-study) |
| Require a coverage label on 10% of cases, with zero hits in 20 trials | `checkCoverage()` reports `inconclusive`. The exact 95% interval runs from 0% through 16.84%. [Coverage implementation](../src/statisticsCoverage.ts) |

The repository's [evidence suite](evidence/README.md) contains reproducible experiments on witness density, boundary bias, sampling budgets, and shrinking. Its single-generator calibration study covers a different sampling design from the correlated multi-binding probe above. The detection and shrinking comparisons measure different configurations of FluentCheck.

<details>
<summary>Run the probes</summary>

```sh
node --import tsx --input-type=module <<'JS'
import assert from 'node:assert/strict'
import * as fc from './src/index.ts'
import {FlatExplorer} from './src/strategies/FlatExplorer.ts'

const bit = fc.integer(0, 1)
const equal = ({x, y}) => x === y
for (const flat of [false, true]) {
  const strategy = fc.strategy().defaultStrategy()
  if (flat) strategy.withExplorer(() => new FlatExplorer())
  const scenario = () => fc.scenario().config(strategy)
  const options = {seed: 42}
  console.log(flat ? 'flat' : 'nested', {
    forallExists: scenario().forall('x', bit).exists('y', bit).then(equal).check(options).satisfiable,
    existsForall: scenario().exists('y', bit).forall('x', bit).then(equal).check(options).satisfiable
  })
}

const exhausted = fc.scenario()
  .config(fc.strategy().withSampleSize(1).withRandomGenerator(() => () => 0, 42))
  .exists('x', bit)
  .then(({x}) => x === 1)
  .check()
assert.throws(() => exhausted.assertNotSatisfiable(), /without finding a witness/)
console.log('exhausted', {outcome: exhausted.outcome, reason: exhausted.reason})

const defaultBudget = fc.scenario().forall('x', fc.integer())
  .then(() => true).checkWithConfidence(0.95, {seed: 42})
const largerBudget = fc.scenario()
  .config(fc.strategy().defaultStrategy().withSampleSize(4000)
    .withConfidence(0.95).withPassRateThreshold(0.999))
  .forall('x', fc.integer()).then(() => true).check({seed: 42})
const minimumConfidence = fc.scenario()
  .config(fc.strategy().withSampleSize(1000).withMinConfidence(0.95).withMaxIterations(10_000))
  .forall('x', fc.integer()).then(() => true).check({seed: 42})
for (const [label, result] of Object.entries({defaultBudget, largerBudget, minimumConfidence})) {
  console.log(label, {
    tests: result.statistics.testsRun,
    confidence: result.statistics.confidence,
    satisfiable: result.satisfiable
  })
}

for (const withUnusedBinding of [false, true]) {
  const claims = []
  for (let seed = 1; seed <= 100; seed++) {
    const seen = new Set()
    const strategy = fc.strategy().defaultStrategy().withSampleSize(4000)
      .withConfidence(0.95).withPassRateThreshold(0.999)
    const outer = fc.scenario().config(strategy).forall('x', fc.integer(1, 100_000))
    const scenario = withUnusedBinding ? outer.forall('y', fc.integer(1, 100_000)) : outer
    const result = scenario.then(({x}) => {
      seen.add(x)
      return x % 100 !== 42
    }).check({seed})
    if (result.satisfiable && result.statistics.confidence >= 0.95) {
      claims.push({seed, tests: result.statistics.testsRun, distinctX: seen.size})
    }
  }
  console.log('pass-rate claims', {withUnusedBinding, count: claims.length, first: claims[0]})
}

const coverage = fc.scenario()
  .config(fc.strategy().withSampleSize(20).withRandomGenerator(() => () => 0.5, 42))
  .forall('x', fc.integer())
  .cover(10, () => false, 'required category')
  .then(() => true)
  .checkCoverage()
console.log('coverage', coverage.statistics.coverageResults)
JS
```

</details>

## What the pilot established

Exact search on the two-worker allocator returned a shrunk failure and a concrete feasible assignment. At the same discovery budget, fast-check plus manual search found a failure in 64 of 100 seeded runs and identified the failing instance. The exact check also exposed the positive assignment in the result. This gives FluentCheck a useful workflow for small enumerable domains. Detection rates depend on enumeration order and the distribution of failures. [Allocator pilot](roadmap.md#3-validate-bounded-quantified-search-on-a-real-workload)

A second study checked unit jobs with release times and deadlines. The exact runner decided the same formulas as a plain loop and returned the job windows that refuted the flawed dispatch rule. The plain loop ran faster. At the smaller budget, fast-check could find a failure even when the exact search exhausted its budget in reverse order. Modeling schedules as permutations helped both libraries. [Scheduler study](research/quantified-scheduling.md)

The confidence and coverage changes make FluentCheck's claims interpretable under a stated distribution. Fresh tuple sampling also improves detection on the roadmap's multi-input fixtures, with a measured runtime cost for passing checks. [Sampling comparison](roadmap.md#2-improve-sampling-for-ordinary-universal-checks) · [Confidence calibration](roadmap.md#4-define-how-confidence-and-coverage-are-measured)

Further work on automatic size estimation or a broader generator catalog can follow evidence from that pilot. Fast-check already has substantial distribution and adoption. In November 2026 npm recorded 317,037,311 downloads for fast-check, while the public registry lookup for FluentCheck returned HTTP 404 under the name in its README. Download counts measure package downloads. An installable release and a convincing workflow are separate milestones. [npm download data](https://api.npmjs.org/downloads/point/2026-11-01:2026-11-30/fast-check) · [FluentCheck registry lookup](https://registry.npmjs.org/fluent-check) · [FluentCheck README](../README.md#installation)
