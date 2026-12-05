# FluentCheck compared with other property-testing libraries

FluentCheck is a TypeScript property-testing library inspired by fast-check. A test describes a property, such as a sort preserving every element and its duplicates. Composable generators supply inputs. When the runner finds a failure, shrinking searches for a simpler counterexample and the result includes a seed for replay. Use `prop()` for straightforward properties or `scenario()` to name typed inputs and express setup, actions, assertions, and quantifiers. [Fluent API](fluent-api.md) · [Composable generators](composable-arbitraries.md) · [Shrinking](smart-shrinking.md)

The strongest reason to invest in FluentCheck is **bounded quantified testing with replayable witnesses**. The current API already expresses mixed quantifiers. A credible implementation also needs to preserve their meaning during search and shrinking, and tell users when a search ran out of evidence. Pass-rate and coverage inference could become a second reason to use the library once their results reflect how inputs were sampled.

## Where the libraries differ

| Library | Relevant capabilities and differences |
| --- | --- |
| **fast-check** | Written in TypeScript, with typed generators, shrinking, seed-and-path replay, and configurable `numRuns`. Its `statistics()` reports the distribution of generated inputs. `oneof()` uses equal branch weights by default and accepts explicit weights. It also provides command-based model testing and scheduling tools for testing races. [Source](https://github.com/dubzzz/fast-check) · [Runner](https://fast-check.dev/docs/api/interfaces/Parameters/) · [Statistics](https://fast-check.dev/docs/api/functions/statistics/) · [Combinators](https://fast-check.dev/docs/core-blocks/arbitraries/combiners/any/#oneof) · [Model-based testing](https://fast-check.dev/docs/advanced/model-based-testing/) · [Race testing](https://fast-check.dev/docs/advanced/race-conditions/) |
| **Hypothesis** | Python's `find()` searches for and shrinks an example satisfying a predicate. Its main runner can replay stored failures and use feedback from `target()` to guide generation. The example budget governs a search, with rules for cases such as exhausting a finite space. [Witness search](https://hypothesis.readthedocs.io/en/latest/_modules/hypothesis/core.html#find) · [Replay](https://hypothesis.readthedocs.io/en/latest/tutorial/replaying-failures.html) · [Targeted testing](https://hypothesis.readthedocs.io/en/latest/reference/api.html#hypothesis.target) · [Example counts](https://hypothesis.readthedocs.io/en/latest/explanation/test-case-count.html) |
| **Haskell QuickCheck** | `cover` and `coverTable` declare category frequencies. `checkCoverage` can keep sampling to decide whether the frequencies meet the requirements. FluentCheck's `checkCoverage()` currently evaluates plausibility after a run. [QuickCheck coverage](https://hackage-content.haskell.org/package/QuickCheck-2.16.0.0/docs/Test-QuickCheck.html#v:checkCoverage) |
| **ScalaCheck** | Provides both `forAll` and `exists` as property combinators. FluentCheck exposes their nesting in one typed chain and stores the ordered quantifiers in a scenario that an explorer can inspect. [ScalaCheck implementation](https://raw.githubusercontent.com/typelevel/scalacheck/main/core/shared/src/main/scala/org/scalacheck/Prop.scala) · [FluentCheck scenario representation](../src/Scenario.ts) |

FluentCheck also exposes sampling, exploration, and shrinking strategies. Its `union()` weights branches by their reported sizes, and filtered generators estimate how many inputs survive a predicate. These choices affect which inputs a test sees. Overlapping branches and many-to-one mappings complicate distinct-size estimates, so the weights can diverge from the relative number of distinct values. Explicit weights are available when the test author has a distribution in mind. [Strategy configuration](customizable-strategies.md) · [Union implementation](../src/arbitraries/ArbitraryComposite.ts) · [Size estimation research](research/size-estimation/README.md) · [Explicit weights](../src/arbitraries/ArbitraryWeighted.ts)

## Observed behavior and limits

These probes ran against the local source at `38bd86c` with the working-tree changes present on December 5, 2026. The code below reproduces the checks from the repository root with development dependencies installed.

| Probe | Observed result |
| --- | --- |
| Mixed quantifiers over `{0, 1}` with the predicate `x === y` | `forall(x).exists(y)` passes because each `x` can have its own match. `exists(y).forall(x)` fails under nested exploration because it requires one common `y`. The flat prototype passes the latter by testing pairs at the same sample index. [Nested explorer](../src/strategies/explorer/NestedLoopExplorer.ts) · [Flat prototype](../src/strategies/FlatExplorer.ts) |
| One draw to find `1` in `{0, 1}`, with the generator forced to draw `0` | The original result allowed `assertNotSatisfiable()` to succeed. The check now returns `outcome: 'exhausted'` with reason `no-witness`. The legacy boolean remains `false`, and both satisfiability assertions explain that the search ran out of evidence. [Outcome handling](../src/check/runCheck.ts) · [Public assertions](../src/FluentResult.ts) |
| Always-passing property, asking for 95% confidence that the pass rate exceeds 99.9% | `checkWithConfidence(0.95)` at the default 1,000-test budget reports 63.27% confidence and `satisfiable: true`. A 4,000-test budget gives the runner room to reach 95.03% at 3,000 tests. Setting `withMinConfidence(0.95)` and raising `maxIterations` while keeping `sampleSize` at 1,000 still runs 1,000 evaluations because the default explorer prepares its samples from `sampleSize`. [Confidence calculation](../src/statistics/confidence/bayesianConfidence.ts) · [Budget evaluation](../src/strategies/explorer/AbstractExplorer.ts) |
| Property failing on exactly 1% of the integers in `1..100_000`, same 100 seeds and 4,000-test budget | A target of 95% confidence that the pass rate exceeds 99.9% was reached in **0 of 100** runs with `x` alone and **65 of 100** with an additional quantified `y` ignored by the predicate. The first claimed result with `y` recorded 3,000 passing evaluations from just 48 distinct `x` values. The nested explorer reuses sampled `x` values across combinations, and the confidence calculation counts every evaluation. [Sampling implementation](../src/strategies/explorer/AbstractExplorer.ts) · [Sample-budget study](evidence/README.md#18-sample-budget-distribution-study) |
| Require a coverage label on 10% of cases, with zero hits in 20 trials | `checkCoverage()` marks the requirement satisfied because the upper end of its 95% Wilson interval is 16.11%. The target is still plausible under this rule. An interval spanning the target also admits frequencies below it. [Coverage implementation](../src/statisticsCoverage.ts) |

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

## Where to invest

See the [improvement roadmap](roadmap.md) for the order of work and the checks for each milestone.

1. **Expose why a search ended.** Return distinct outcomes for a witness or counterexample, a conclusion established by exhaustive search over a declared finite domain, and an inconclusive search. Make assertions and reports honor that distinction. Use tiny exhaustive domains as an independent oracle for quantifier ordering, and check that shrinking preserves the result and produces replayable evidence. The existing outcome proposal is a starting point for exposing completion. [OpenSpec outcome proposal](../openspec/changes/update-fluentresult-outcomes/proposal.md)
2. **Tie pass-rate and coverage claims to the sampling design.** Start with fresh draws of complete inputs from a declared fixed distribution. Keep corner-case search available for bug finding. For coverage, a lower bound at or above the minimum supports meeting the requirement and an upper bound below it supports missing it. An interval spanning the target is inconclusive. Start with a fixed sample budget and an interval appropriate to the model. If early stopping is needed, use a sequential method with validity at the stopping time under its sampling assumptions. [Confidence sequences](https://arxiv.org/abs/1810.08240)
3. **Test the quantified workflow on a real scheduler, allocator, or solver.** For example, generate small scheduling problems and exhaustively check whether each admits a valid schedule. If the production scheduler rejects a feasible problem, return a shrunk problem and a replayable valid schedule it missed. Measure against fast-check plus hand-written search with the same predicate-evaluation budget. Compare the test code required, agreement with the exhaustive oracle, and the effort to reproduce and diagnose a failure. This comparison is still to be run.

Further work on automatic size estimation or a broader generator catalog can follow evidence from that pilot. Fast-check already has substantial distribution and adoption. In November 2026 npm recorded 317,037,311 downloads for fast-check, while the public registry lookup for FluentCheck returned HTTP 404 under the name in its README. Download counts measure package downloads. An installable release and a convincing workflow are separate milestones. [npm download data](https://api.npmjs.org/downloads/point/2026-11-01:2026-11-30/fast-check) · [FluentCheck registry lookup](https://registry.npmjs.org/fluent-check) · [FluentCheck README](../README.md#installation)
