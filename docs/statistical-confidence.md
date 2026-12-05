# Confidence and coverage from independent draws

FluentCheck uses independent draws with replacement for confidence and coverage checks on universal scenarios. Each tuple draws one value from every arbitrary. The distribution is the product of those arbitraries' `pick` distributions using the configured RNG. Use stable generators and predicates. Corner injection, deduplication, and caching are available for ordinary exploration and shrinking.

Mixed quantifiers and explicitly selected nested, exhaustive, or custom explorers still evaluate the property with their configured semantics. They can report descriptive counts and labels. Independent-sample confidence and coverage intervals are available from the statistical runner.

## Confidence-based testing

```typescript
const result = fc.scenario()
  .config(fc.strategy().withSampleSize(4_000).withPassRateThreshold(0.999))
  .forall('x', fc.integer(0, 1_000))
  .then(({x}) => x * x >= 0)
  .checkWithConfidence(0.95)

result.assertComplete()
result.assertSatisfiable()
```

- `withConfidence(level)` stops at the first scheduled confidence check that meets the target. The default check interval is 100 draws. The sample budget bounds execution.
- `withMinConfidence(level)` runs at least the sample budget unless a counterexample is found. When `withMaxIterations(n)` provides room to continue, it can extend the budget until it reaches the target or the cap.
- `withPassRateThreshold(q)` sets the pass rate under test. Its default is `0.999`. With a threshold alone, FluentCheck uses a fixed cap and reports the evidence accumulated by the first failure or the end of the sample.
- A counterexample stops a confidence check immediately. An unmet confidence target yields `outcome: 'exhausted'`. `assertComplete()` detects that result.

`statistics.confidence` is `1 - q^k` when the run has observed `k` valid passes and zero failures. It is zero once a counterexample appears. The pass rate concerns draws for which preconditions hold. `statistics.credibleInterval`, when present, describes the same independent observations with a separate Beta(1, 1) prior. It is a Bayesian interval and serves as a descriptive statistic.

### Why the stopping rule holds

For a fixed confidence level `1 - α`, let `k₀` be the first whole `k` satisfying `q^k ≤ α`. Any positive declaration requires that the first `k₀` valid draws all pass. Under a true pass rate `p ≤ q`, that event has probability `p^k₀ ≤ q^k₀ ≤ α`. Checking repeatedly or stopping at the first crossing preserves that bound. When the probability of passing preconditions is positive and each draw follows the same independent distribution, the valid draws retain the conditional pass rate. The raw sample cap still counts discarded draws.

For `q = 0.999`, 95% confidence requires 2,995 consecutive valid passes. With checks every 100 draws, an uninterrupted run ordinarily stops at 3,000. A 1,000-draw check can reach approximately 63.23% confidence at that threshold.

`sampleSizeForConfidence(q, level)` uses the runner's first-failure rule. It returns `Infinity` when the required count exceeds JavaScript's safe integer range. `statistics.confidenceReport` gives the effective draw cap, stop reason, valid passes, failures, discards, and the remaining passes for each requested goal. A zero-failure run with valid draws also includes a one-sided upper failure-rate bound at the requested confidence. The bound concerns the pass-rate distribution conditional on preconditions. Text, Markdown, and JSON display this evidence and the separate Bayesian interval. [Runner and fast-check measurements](performance/statistical-guidance.md#confidence-planning-and-reporting)

## Coverage targets

`checkCoverage()` draws a fixed number of complete universal tuples. It counts each `cover` or `coverTable` target separately, including observations from discarded tuples. The interval estimates each target's frequency in the generated input distribution. Each target has its own two-sided Clopper–Pearson interval at the requested confidence level, 95% by default. [Exact binomial intervals](https://www.itl.nist.gov/div898/software/dataplot/refman2/auxillar/exacbici.htm)

- `met` means the interval starts at or above the required percentage.
- `missed` means the interval ends below the required percentage. `checkCoverage()` throws a `CoverageError` for confirmed misses by default.
- `inconclusive` means available evidence spans the threshold. For example, zero hits in 20 draws give a 95% interval from 0% through 16.84%, so a 10% target is inconclusive.

The `satisfied` convenience flag is true for `met`. If a custom explorer or mixed quantifier order supplies no fixed-budget sample, coverage remains inconclusive for positive targets. For grouped claims, the per-target confidence levels apply individually.

Each entry gives stage counts when the explorer tracks them. Generated tuples reached the classifier. Evaluated tuples started an assertion, which can itself call `pre()` and discard them. Eligible tuples completed with a passing or failing verdict. `statistics.coverageObservations.totals` contains the denominators. The interval still concerns generated frequency. One category can have a `met` generated-frequency target and zero eligible cases.

`checkCoverage({throwOnMiss: false, seed})` returns the property result and coverage evidence together. A default `CoverageError` exposes the same data through `error.result`. `result.assertCoverage()` requires every target to be met. To allow inconclusive entries, use `result.assertCoverage({allowInconclusive: true})`. Use the result's property assertions separately. [Coverage benchmark](performance/statistical-guidance.md#coverage-stages)

### Monitoring at planned looks

Use `checkCoverage({lookInterval: 100, confidence: 0.95})` to inspect every 100 draws and at the draw cap. Use `lookInterval: 1` to inspect each draw. The check can stop at a look where a target is missed or all targets are met and a valid property evaluation has been observed. The default keeps the full fixed sample. Coverage still describes the generated frequencies. A property counterexample found before a coverage decision is retained.

With error allowance `α` and `L` planned looks, each interval uses two-sided error `α/L`. With `simultaneous: true` and `M` targets, each uses `α/(L × M)`. The union bound then controls the chance that any interval in the specified family misses its true value, even for overlapping targets and early stopping at a planned look. `statistics.coverageInference` reports the planned and completed looks and the error per interval. Each target includes its adjusted `intervalConfidence`. An interrupted, undecided run reports descriptive counts. [Monitoring profile and calibration](performance/statistical-guidance.md#coverage-monitoring)

## Validation

The [roadmap](roadmap.md#4-define-how-confidence-and-coverage-are-measured) records the multi-binding calibration, the fixed-sample interval tests, and a CPU benchmark. Earlier [evidence studies](evidence/README.md) record the sampling and inference methods in use when they ran.
