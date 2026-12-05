# FluentCheck improvement roadmap

Make results trustworthy first, improve ordinary property tests next, and then validate bounded quantified search on a real workload. The milestones below use the behavior observed on `main` at `827e1af`. The [library comparison](fluentcheck-comparison.md) contains the runnable probes.

## 1. Make outcomes and shrinking trustworthy

Start with the existing outcome proposal. Expose distinct results for a counterexample, a witness, a completed sampled run, and budget exhaustion. Keep `satisfiable` for compatibility and update assertions and reporting to use the explicit outcome. The first regression test should search for `1` in `{0, 1}` with one draw forced to `0`. The check should report an inconclusive search, and `assertNotSatisfiable()` should reject that result. Cover the same case under `forall().exists()`, where an unfinished inner search currently risks being reported as a counterexample. [Outcome proposal](../openspec/changes/update-fluentresult-outcomes/proposal.md) · [Nested quantifier evaluation](../src/strategies/explorer/NestedLoopExplorer.ts)

Follow with the filtered shrinker. A filter accepting only `13` and `80` should keep `13` eligible when shrinking from `80`, even when every corner case fails the filter. Check that accepted shrinks stay in the generator's domain, are strictly simpler under its ordering, and still reproduce the original failure. Keep heuristic priorities within an evaluation budget and preserve a fallback for the rest of the candidate space. [Shrinking findings and design](research/shrink-candidate-prioritization.md)

The outcome contract now distinguishes all four cases and preserves exhaustion through reporting and coverage. The three-binding CPU benchmark identified unwrap work as the largest cost. Reusing a single conversion of each tuple reduced the profiled median for 300 checks from 139.6 ms to 84.5 ms on the local Node 26 runner, with the same 1,530,900 evaluations over seven measured batches. [Result contract](reporting.md#using-check-as-a-data-api)

Filtered shrinking now keeps the underlying candidate space open and uses the underlying shrink order. The sparse filter regression shrinks from `80` to `13` with a one-candidate shrink budget and replays from the same seed. In a separate benchmark of `x < 102` on even integers from 0 through 1,000, the CPU profile showed that deduplication repeatedly computed size confidence intervals it never used. With a direct point estimate in that loop, the profiled median for 120 checks fell from 3,074 ms to 888 ms on Node 26. Across seven batches with the same seeds, the runner found `102` in 817 of 840 checks, up from 790, while predicate calls rose from 97,023 to 99,750.

## 2. Improve sampling for ordinary universal checks

With three inputs and a budget of 1,000, the nested runner evaluated 729 combinations using just nine distinct values for the first input. The default now draws fresh complete tuples for checks with multiple universal bindings. Mixed quantifiers still use nested evaluation, and `withNestedExploration()` makes the previous sampling schedule available for replay. [Sample allocation](../src/strategies/explorer/AbstractExplorer.ts) · [Tuple-sampling implementation](../src/strategies/explorer/TupleSamplingExplorer.ts)

At the same limit of 729 predicate evaluations, the nested runner saw nine distinct values per binding at seed 42. Tuple sampling saw 726, 727, and 729. Across 500 seeds, detections rose from 27 to 500 for a bug depending on `x` alone and from 145 to 247 for a bug involving all three bindings. Both runners stop evaluating at the first hit. On a passing property, the profiled median per 300 checks was 83 ms for nested exploration and 100 ms for fresh tuples. Both performed 1,530,900 evaluations across seven batches. Tests verify mixed quantifier order and replay of a shrunk tuple with mapped values.

Reproduce the comparison with `npm run build`, then `node scripts/benchmark-tuple-sampling.mjs nested` and `node scripts/benchmark-tuple-sampling.mjs tuple`. Pass `--cpu-prof` to Node to collect the profiles. [Benchmark](../scripts/benchmark-tuple-sampling.mjs)

## 3. Validate bounded quantified search on a real workload

`withExhaustive()` now evaluates enumerable domains in quantifier order and distinguishes an exact decision from an exhausted search. It preserves concrete examples and the leading bindings that decide mixed formulas. The test suite compares all 256 Boolean truth tables under each of eight three-binding quantifier orders against independent truth-table reduction. On the passing allocator matrix, the profiled median per 300 checks was 15.5 ms for exact search and 19.8 ms for the nested sampler, with 268,800 evaluations each across seven batches. [Exact search contract](customizable-strategies.md#finite-domain-search)

The pilot checks an input-order first-fit allocator for two workers. A subset-sum oracle independently verifies feasibility over eight instances and 16 possible assignments per instance. At a discovery limit of 32 pair evaluations, exact search found a failing instance in six evaluations. Shrinking took 43 additional evaluations and reduced the instance from capacity 9 with jobs `[4,4,5,5]` to capacity 3 with jobs `[1,1,2,2]`. The result carries the feasible assignment `[1,0,1,0]`, which assigns load 3 to each worker.

With the same discovery limit, fast-check 4.11.0 plus manual assignment search found failures in 64 of 100 seeded runs. Its counterexample is the allocator instance index. A replay of the manual search recovers the assignment. Exact search exposes the assignment in the result and applies one budget across both bindings. This pilot measures a fixed finite workload with the failing case early in enumeration. Detection depends on ordering and budget for both methods. [Allocator benchmark](../scripts/benchmark-exhaustive-allocator.mjs) · [fast-check runner](https://fast-check.dev/docs/api/functions/check/)

To reproduce, run `npm run build` and `node --cpu-prof scripts/benchmark-exhaustive-allocator.mjs`. For the comparison, install `fast-check@4.11.0` in a separate directory and pass that directory as the script's first argument.

## 4. Define how confidence and coverage are measured

Start with a fixed budget of independent draws from a stated distribution. Label each coverage target as met, missed, or inconclusive. For a 10% target with zero hits in 20 trials, the current interval overlaps the target, so the result should be inconclusive. Calibrate the method on multiple input bindings, including the documented case where an unused input inflated the reported confidence. Add early stopping once the inference remains valid at the stopping time under the sampling assumptions. [Current coverage rule](../src/statisticsCoverage.ts) · [Confidence reproduction](fluentcheck-comparison.md#observed-behavior-and-limits) · [Confidence sequences](https://arxiv.org/abs/1810.08240)

## Release work in parallel

At the roadmap review on December 5, 2026, `master` was the published default branch, the Node CI workflow targeted `main`, and the public npm registry returned HTTP 404 for `fluent-check`. Align CI with the branch used for releases and add a packaged-install smoke test in a clean consumer project. Verify a runtime import and TypeScript declarations from the resulting package on a supported Node version. [Published repository](https://github.com/fluent-check/fluent-check) · [CI workflow](../.github/workflows/node.js.yml) · [npm registry lookup](https://registry.npmjs.org/fluent-check)

CI now covers pushes and pull requests on `main` and `master`. `npm run test:package` installs a tarball in a clean project, type-checks a TypeScript consumer, and runs it. The release workflow passes the verified tarball to its publishing job. Local package and coverage checks ran on Node 24 and 26. [CI and release workflow](actions.md)

Earlier GitHub coverage runs timed out in the email generator tests. The CPU profile showed that most time went into building and rejecting candidates. Generating the alphabetic suffix directly reduced the profiled median for a 1,000-evaluation email check from 689 ms to 49 ms on Node 26 over seven seeds. Array element draws now use the supplied seed, so replay covers array contents as well as lengths.

Defer full Monte Carlo Tree Search and broader generator work until the bounded-search pilot shows a measurable benefit.
