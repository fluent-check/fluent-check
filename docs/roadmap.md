# FluentCheck improvement roadmap

Make bounded quantified testing usable in a production test suite. A developer should be able to install FluentCheck, express a finite `forall().exists()` property, and reproduce a failing case from the result. The allocator and scheduler studies establish what works on small domains and show where domain modeling and search order matter. [Allocator pilot](#3-validate-bounded-quantified-search-on-a-real-workload) · [Scheduler study](research/quantified-scheduling.md)

## Release milestone

### 1. Ship an installable release and one complete example

Publication is deferred.

CI already tests the tarball in a clean consumer on Node 24 and 26. As of December 5, 2026, GitHub still defaults to `master`, the maintained code is on `main`, and the public npm registry returns HTTP 404 for `fluent-check`. Align the repository's default branch and release tag with the maintained code. Publish the tarball that passed the release workflow. Turn the scheduler study into a short walkthrough covering a proven pass, a refutation with job windows, and an exhausted search. [Repository](https://github.com/fluent-check/fluent-check) · [npm registry](https://registry.npmjs.org/fluent-check) · [Release workflow](actions.md#release-process)

This milestone is complete when a clean project can install the published version by name, type-check it, and run the walkthrough on Node 24 and 26.

## Next milestones

### 3. Validate the workflow in a consuming project

Find one real configuration, scheduler, or protocol regression with a finite model and an independent oracle. Have a developer from that project install the release, write the check, and replay a failure. Compare the FluentCheck version with the reference loop or the project's existing property-testing approach at the same evaluation budget. Record setup, proof cost, and how much custom search or reporting code the developer needed. [Study methodology](research/quantified-scheduling.md)

This milestone is complete when the consuming project has a runnable regression and the comparison identifies a concrete benefit or a specific reason to keep the existing approach.

### 4. Extend exact search where the pilot needs it

Use the pilot to choose one extension. Finite filtered domains and domains that depend on an earlier binding are candidates worth testing. Any extension must preserve quantifier order and count work spent finding eligible inputs, including rejections. Verify complete decisions and exhausted runs against an independent oracle before exposing the capability. [Exhaustive generation issue](https://github.com/fluent-check/fluent-check/issues/457)

The dependent-domain prototype reduced the small scheduler proof from 439 to 142 predicate evaluations. Compiling slot masks reduced generation work, and matching eliminated whole-schedule evaluation where the property only needed an existence decision. For an eight-job precedence refutation, lowering the declared constraint to restricted matching reduced domain work from 455 to six. Use these cases to design a budgeted finite-domain API that can enumerate values and decide declared constraints. [Dependent-domain experiment](research/quantified-scheduling.md#dependent-schedule-domains) · [Constraint lowering](research/quantified-scheduling.md#lowering-declared-constraints)

A second solver propagates precedence through contiguous integer windows and constructs a witness in one pass. It completed a 24-job precedence check in 124 work units including preparation, compared with 2,599 for repeated matching. Keep matching available for small or noncontiguous domains and select the interval solver when its domain contract holds. [Interval solver experiment](research/quantified-scheduling.md#compile-precedence-into-time-windows)

For performance work within these milestones, profile the affected workload and compare builds at equal evaluation budgets on both supported runtimes. Use the existing benchmark suite to detect changes to ordinary sampling, exact search, shrinking, coverage, and replay. Keep broader stateful testing on the research backlog. Keep shrink prioritization opt-in and use the adversarial filter suite to judge any future Monte Carlo Tree Search experiment. [Runner benchmarks](performance/runner-profile.md) · [Stateful testing issue](https://github.com/fluent-check/fluent-check/issues/527) · [Shrink prioritization study](research/shrink-candidate-prioritization.md#equal-budget-experiment)

### 5. Report what a statistical check established

Use the same sample-size calculation in the planner and independent first-failure runner. A 99.9% pass-rate claim at 95% confidence requires 2,995 valid passes. With 1,000 valid passes and no failures, report an upper failure-rate bound of about 0.299% and the remaining 1,995 valid passes. Show the tested threshold, draw limit, discards, stop reason, and whether the requested evidence was obtained. Preserve the structured inference and the separate Bayesian interval in console and JSON. Check exact stopping boundaries and large sample-size requests against an independent calculation. [Confidence contract](statistical-confidence.md)

### 6. Explain coverage gaps and support planned monitoring

Report how many generated cases reached each category, how many passed preconditions, and how many reached the assertions. A category can meet its generated-frequency target when every matching case is discarded. Preserve the property outcome and coverage report together when a target misses, and let a CI consumer choose whether to require a conclusive result. Keep the fixed-budget check as the default. For optional interval-based monitoring, account for all planned looks and offer simultaneous intervals when the report makes a joint claim about several targets. Calibrate these modes on exact binomial fixtures and compare at equal draw budgets with fast-check. [Coverage contract](statistical-confidence.md#coverage-targets)

### 7. Turn coverage gaps into targeted checks

Measure how often broad tree sampling reaches the locally ordered family. Use the coverage report to give that family a separate search budget and keep a replayable counterexample. Report broad coverage and targeted discovery separately. Compare equal inputs and equal budgets with fast-check's category statistics and run details, including predicate calls, generation work where available, and report overhead. [Tree comparison](research/fast-check-ports.md#recursive-search-trees)

## Delivered work and measurements

The initial work made outcomes trustworthy, improved ordinary property tests, and validated bounded quantified search on real workloads. The first milestones use the behavior observed at `827e1af`. The follow-up milestones review those changes against `1c3cca9`. The [library comparison](fluentcheck-comparison.md) contains the runnable probes.

### 1. Make outcomes and shrinking trustworthy

The outcome contract distinguishes counterexamples, witnesses, completed sampled runs, and exhausted searches while retaining `satisfiable` for compatibility. Searching for `1` in `{0, 1}` with one draw forced to `0` yields `exhausted` and fails `assertNotSatisfiable()`. The same regression under `forall().exists()` preserves exhaustion through reporting and coverage. [Outcome proposal](../openspec/changes/archive/2026-12-05-update-fluentresult-outcomes/proposal.md) · [Result contract](reporting.md#using-check-as-a-data-api)

The three-binding CPU benchmark identified unwrap work as the largest cost. Reusing a single conversion of each tuple reduced the profiled median for 300 checks from 139.6 ms to 84.5 ms on the local Node 26 runner, with the same 1,530,900 evaluations over seven measured batches.

Filtered shrinking now keeps the underlying candidate space open and uses the underlying shrink order. The sparse filter regression shrinks from `80` to `13` with a one-candidate shrink budget and replays from the same seed. In a separate benchmark of `x < 102` on even integers from 0 through 1,000, the CPU profile showed that deduplication repeatedly computed size confidence intervals it never used. With a direct point estimate in that loop, the profiled median for 120 checks fell from 3,074 ms to 888 ms on Node 26. Across seven batches with the same seeds, the runner found `102` in 817 of 840 checks, up from 790, while predicate calls rose from 97,023 to 99,750. [Shrinking findings and design](research/shrink-candidate-prioritization.md)

A later comparison isolated the change to evaluate each fully bound shrink candidate once. With replacement, shrink predicate calls fell from 10,737,146 to 126,889 across 840 runs, and both revisions reached `102` in 588 runs. Without replacement, both revisions reached `102` in 819 runs with 90,979 shrink predicate calls and 6,222,965 filter calls. The two metrics distinguish evaluating a candidate from finding it. [Filtered shrinking benchmark](performance/runner-profile.md#fully-bound-filtered-shrinking)

### 2. Improve sampling for ordinary universal checks

With three inputs and a budget of 1,000, the nested runner evaluated 729 combinations using just nine distinct values for the first input. The default now draws fresh complete tuples for checks with multiple universal bindings. Mixed quantifiers still use nested evaluation, and `withNestedExploration()` makes the previous sampling schedule available for replay. [Sample allocation](../src/strategies/explorer/AbstractExplorer.ts) · [Tuple-sampling implementation](../src/strategies/explorer/TupleSamplingExplorer.ts)

At the same limit of 729 predicate evaluations, the nested runner saw nine distinct values per binding at seed 42. Tuple sampling saw 726, 727, and 729. Across 500 seeds, detections rose from 27 to 500 for a bug depending on `x` alone and from 145 to 247 for a bug involving all three bindings. Both runners stop evaluating at the first hit. On a passing property, the profiled median per 300 checks was 83 ms for nested exploration and 100 ms for fresh tuples. Both performed 1,530,900 evaluations across seven batches. Tests verify mixed quantifier order and replay of a shrunk tuple with mapped values.

With the generator from milestone 8, the same experiment found the single-input bug in 29 nested runs and 500 tuple runs. It found the interaction bug in 146 nested runs and 239 tuple runs. The three tuple bindings saw 728, 727, and 729 values at seed 42.

Reproduce the comparison with `npm run build`, then `node scripts/benchmark-tuple-sampling.mjs nested` and `node scripts/benchmark-tuple-sampling.mjs tuple`. Pass `--cpu-prof` to Node to collect the profiles. [Benchmark](../scripts/benchmark-tuple-sampling.mjs)

### 3. Validate bounded quantified search on a real workload

`withExhaustive()` now evaluates enumerable domains in quantifier order and distinguishes an exact decision from an exhausted search. It preserves concrete examples and the leading bindings that decide mixed formulas. The test suite compares all 256 Boolean truth tables under each of eight three-binding quantifier orders against independent truth-table reduction. On the passing allocator matrix, the profiled median per 300 checks was 15.5 ms for exact search and 19.8 ms for the nested sampler, with 268,800 evaluations each across seven batches. [Exact search contract](customizable-strategies.md#finite-domain-search)

The pilot checks an input-order first-fit allocator for two workers. A subset-sum oracle independently verifies feasibility over eight instances and 16 possible assignments per instance. At a discovery limit of 32 pair evaluations, exact search found a failing instance in six evaluations. Shrinking took 43 additional evaluations and reduced the instance from capacity 9 with jobs `[4,4,5,5]` to capacity 3 with jobs `[1,1,2,2]`. The result carries the feasible assignment `[1,0,1,0]`, which assigns load 3 to each worker.

With the same discovery limit, fast-check 4.11.0 plus manual assignment search found failures in 64 of 100 seeded runs. Its counterexample is the allocator instance index. A replay of the manual search recovers the assignment. Exact search exposes the assignment in the result and applies one budget across both bindings. This pilot measures a fixed finite workload with the failing case early in enumeration. Detection depends on ordering and budget for both methods. [Allocator benchmark](../scripts/benchmark-exhaustive-allocator.mjs) · [fast-check runner](https://fast-check.dev/docs/api/functions/check/)

To reproduce, run `npm run build` and `node --cpu-prof scripts/benchmark-exhaustive-allocator.mjs`. For the comparison, install `fast-check@4.11.0` in a separate directory and pass that directory as the script's first argument.

### 4. Define how confidence and coverage are measured

Coverage now uses fixed-budget independent draws from the product of the arbitraries' distributions. Each target is met, missed, or inconclusive. The regression with zero hits in 20 trials yields an exact interval of `[0%, 16.84%]` and an inconclusive 10% target. A test sums the binomial probabilities of each decision at the boundary to verify that each tail stays within its 2.5% error allowance. [Coverage and confidence contract](statistical-confidence.md) · [Exact binomial intervals](https://www.itl.nist.gov/div898/software/dataplot/refman2/auxillar/exacbici.htm)

Confidence checks stop at the first counterexample, at a scheduled crossing of the one-sided test, or at their budget. The first-failure stopping rule has a fixed error bound under independent, stable draws. In the documented unused-input probe, false 95% confidence claims fell from 65 of 100 with nested sampling to zero. At a true pass rate of 95%, 103 of 2,000 seeded runs crossed the 95% test at the first allowed crossing, 59 successes. The null probability for that run of successes is `0.95^59`, about 4.85%.

With the generator from milestone 8, the boundary test crossed in 92 of 2,000 runs, all after 59 successes. The unused-input probe still made zero false claims in 100 runs.

On a passing two-binding property with a 20,000-draw cap, both versions evaluated 3,000 cases per check. Streaming draws and precomputing the stopping threshold reduced the profiled median from 662 ms to 91 ms per 100 checks on Node 26. Run `npm run build` and `node --cpu-prof scripts/benchmark-statistical-checks.mjs` to repeat the current measurements. [Calibration and profile harness](../scripts/benchmark-statistical-checks.mjs)

### Release work in parallel

At the roadmap review on December 5, 2026, `master` was the published default branch, the Node CI workflow targeted `main`, and the public npm registry returned HTTP 404 for `fluent-check`. [Published repository](https://github.com/fluent-check/fluent-check) · [CI workflow](../.github/workflows/node.js.yml) · [npm registry lookup](https://registry.npmjs.org/fluent-check)

CI now covers pushes and pull requests on `main` and `master`. `npm run test:package` installs a tarball in a clean project and type-checks a TypeScript consumer. It runs a sampled counterexample and a mixed-quantifier proof that reports a refuting tuple. The release workflow passes the verified tarball to its publishing job. Local package and coverage checks ran on Node 24 and 26. [CI and release workflow](actions.md)

Earlier GitHub coverage runs timed out in the email generator tests. The CPU profile showed that most time went into building and rejecting candidates. Generating the alphabetic suffix directly reduced the profiled median for a 1,000-evaluation email check from 689 ms to 49 ms on Node 26 over seven seeds. Array element draws now use the supplied seed, so replay covers array contents as well as lengths.

### 5. Extend exact search to structured finite inputs

At `1c3cca9`, `real(0, 2)` inherited integer enumeration. Exact search proved `Number.isInteger(x)` after visiting `0`, `1`, and `2`, even though sampling could produce `1.5`. Real ranges with distinct endpoints now report an unsupported domain in exact mode. Tuples, records, and unions of explicitly enumerable components now support exact search. Products yield one combination at a time and release their iterators after a decision or a budget stop. Tests check an independent eight-value product, mapped pick provenance, optional fields, and early termination on a product with a trillion combinations. [Exact search contract](customizable-strategies.md#finite-domain-search)

An empty domain now decides its quantified suffix without iterating the preceding domains again. In a profiled run of seven batches of 150 checks over `exists(position).exists(empty)`, prefix generation fell from 4,201,050 values to 1,050 and the median batch time on Node 26 fell from 42.9 ms to 1.4 ms. The check now establishes a refutation instead of exhausting the visit budget. Neither version evaluates the predicate. Run `npm run build` and `node --cpu-prof scripts/benchmark-empty-suffix.mjs` to repeat the measurement. [Benchmark](../scripts/benchmark-empty-suffix.mjs)

### 6. Bound rejection sampling and make replay reliable

Filter construction now starts with ten candidate inputs. Each random pick has a shared limit of 2,048 predicate evaluations across nested filters, and each shrink pick has a limit of 128. A limit produces an unavailable pick. Check-local estimates and boundary observations start from the same initial state on replay. Tests cover wide rejecting filters, filters nested through `map`, seeded replay after another run on the same union, and reentrant checks. [Filter limits](composable-arbitraries.md#filtering)

In the Node 26 CPU profile, the former rejection loop spent most of its time in inverse beta calculations. The profiled median for 25 checks on an impossible `0..2047` filter dropped from 162.4 ms to 1.4 ms. With the same seeds, the half-accepting and 1%-accepting filters each returned 22,400 picks with matching checksums. Median times per 50 samples fell from 2.65 ms to 1.76 ms and from 265.3 ms to 19.5 ms respectively. Each sample asked for 64 picks. [Benchmark](../scripts/benchmark-filter-bounds.mjs)

The generator laws now check the values a shrink actually produces. An exact non-empty domain that produces no value still fails the law. An estimated domain can run out of candidates even when its point estimate is positive, as it does when shrinking `51` through a filter that accepts only values at least `51`.

### 7. Stop generating when an ordinary check ends

Ordinary universal checks now draw one input or complete tuple at a time through the standard samplers. They evaluate corner tuples first, deduplicate in draw order when requested, and stop drawing at a counterexample or a strict iteration limit. Custom batch samplers and the nested explorer retain their existing sampling paths. The batch cache separates random, biased, and unique samples. A one-check seed override also leaves the configured seed available for later checks. [Strategy contract](customizable-strategies.md)

Across seven profiled batches of 80 checks with a 5,000-input budget, early failures and three-iteration checks consumed zero random draws after streaming. The eager runner made 8,394,960 draws for each workload. Median batch time fell from 100.9 ms to 1.0 ms for immediate failures and from 80.9 ms to 0.7 ms at the strict cap. On the passing workload, both versions performed 408,240 evaluations and drew 1,219,680 random values, with medians of 26.9 ms and 27.3 ms. Run the benchmark with `npm run build` and `node --cpu-prof scripts/benchmark-streaming-tuples.mjs`. [Benchmark](../scripts/benchmark-streaming-tuples.mjs)

### 8. Cover the full support of wide integer ranges

At `81fcb74`, the default seeded generator passed one 32-bit result to `integer()`. Its full safe-integer range needs 54 bits. In a 5,000-draw probe every value had residue 1 modulo `2^22`, and filtering for even integers produced zero valid cases. The default now uses xoshiro128**. Wide picks assemble a candidate from two words and reject values outside the range. Small ranges still take one draw. Tests use exact integer arithmetic to check both endpoints and their neighbors across the 32-, 53-, and 54-bit boundaries. The default sequence for a given seed changes with this version. [Reference generator](https://prng.di.unimi.it/xoshiro128starstar.c) · [Replay contract](customizable-strategies.md#deterministic-runs)

The updated signed range produced 4,995 distinct low-22-bit residues in 5,000 draws. The even filter completed its full budget of 5,000 checks. Across seven profiled batches of 100 checks, each unfiltered workload completed 3.5 million evaluations. On Node 26 the median batch time changed from 133.7 to 141.0 ms for a small range, 129.3 to 149.6 ms for wide non-negative integers, and 133.5 to 144.3 ms for the full signed range. The wide cases spend more time drawing values in exchange for covering the intended domain. Run `npm run build` and `node --cpu-prof scripts/benchmark-wide-integers.mjs` to reproduce the measurement. [Benchmark](../scripts/benchmark-wide-integers.mjs)

### 9. Validate quantified search on a second workload

The scheduler check uses three jobs with release times and deadlines. A matching oracle verified all 216 workloads. FluentCheck and the plain reference loop agreed on the passing deadline policy, the failing input-order policy, and the exact evaluation count. At a 108-evaluation cap, the full tuple domain found the failure in two of three orders. Using only distinct-slot permutations found it in all three orders and cut the full proof from 1,798 to 439 evaluations. The profiled median for 100 complete proofs dropped from 75.9 ms to 17.6 ms, compared with 2.2 ms and 1.1 ms for a plain loop. The benchmark reports replay evidence and the seeded fast-check comparison. [Scheduler experiment](research/quantified-scheduling.md)

Product traversal now closes outer iterators even if cleanup of an inner iterator throws. Regression tests cover that path and verify that nested exact checks keep their event counts separate.

### 10. Measure shrink prioritization under a fixed budget

Boundary-first shrinking reached the true minimum more often on both simple threshold fixtures. When the property's failure boundary differed from the filter boundary, ordinary shrinking reached the minimum in 49 of 200 runs, boundary-first in 27, and alternating with reserved ordinary attempts in 31. The heuristic stays opt-in. Tracking extrema removed repeated sorts. On a stress case with a large observation history, the profiled median for 50 candidate constructions fell from 148.8 ms to 4.8 ms. Candidate histories matched across all 3,000 short runs before and after the optimization. [Experiment and benchmark](research/shrink-candidate-prioritization.md#equal-budget-experiment)

### 11. Profile and optimize the runner

Filtered unions now use point estimates to choose a branch, and event and target collectors retain only what their reports need. On Node 26, filtered-union sampling dropped from 235.8 ms to 43.0 ms per measured batch, and retained heap in a 100,000-case event check dropped from 4.0 MB to 1.37 MB. Arrays with built-in integer or mapped elements used about 11% less CPU on both supported runners. A separate replay matched 4,800 complete seeded picks and the subsequent RNG values. [Runner profile](performance/runner-profile.md)

### 12. Make quantified results easy to inspect and replay

The typed result distinguishes a complete assignment, a partial exact proof, and exhausted search. Replay re-evaluates the saved branch in quantifier order. The clean tarball consumer reproduces a mixed refutation and verifies exhaustion with a smaller replay budget. It also checks editor completions for named and positional inputs, narrowed generators, classification, and proof bindings. TypeScript now catches factories that require unavailable inputs and classification callbacks that refer to values computed later by setup. [Typed evidence and replay](reporting.md#replaying-a-quantified-result) · [Inference audit and follow-ups](chained-type-inference.md)
