# Statistical guidance benchmarks

## Confidence planning and reporting

The runner and helper now share the first-failure calculation. For a 99.9% pass-rate threshold at 95% confidence, 2,994 valid passes leave the result exhausted and 2,995 meet the goal. At 1,000 valid passes the report shows 1,995 remaining and a one-sided upper failure-rate bound of 0.299%. The stopping decision uses `qⁿ ≤ α`. The helper returns 299,572 valid passes for a 99.999% threshold at 95%, beyond its previous cap of 100,000.

At each budget of 1,000, 2,994, and 2,995, fast-check 4.11.0 reports the number of completed runs. Applying the same binomial threshold to those counts agrees with FluentCheck's decision. The native fast-check run supplies the count and replay seed. The comparison applies the confidence rule separately. [fast-check runners](https://fast-check.dev/docs/core-blocks/runners/) · [One-sided exact binomial bounds](https://www.itl.nist.gov/div898/software/dataplot/refman2/auxillar/exacbici.htm)

The passing scalar workload evaluates 119,800 inputs per measured batch. The harness alternates library execution order and reports median process CPU time over seven batches after a warm-up. This local profile measures this fixture, which includes each library's own integer sampling and runner. It excludes report formatting.

| Runtime | FluentCheck at `e247882` | FluentCheck with report | fast-check 4.11.0 |
| --- | ---: | ---: | ---: |
| Node 26.13.1 | 32.1 ms | 33.6 ms | 53.7 ms |
| Node 24.23.0 | 32.5 ms | 32.8 ms | 52.7 ms |

The Node 26 CPU profile attributes most sampled work to the per-draw paths, including asynchronous statistics context in FluentCheck and random generation in fast-check. The structured confidence report is built once per run. The formatter now serializes the shared statistics object so adding an evidence field does not require a second JSON field list.

## Coverage stages

On the same 1,000 explicit values, FluentCheck reported 1,000 generated tuples, 660 that started an assertion, and 530 eligible verdicts. The even and odd categories each had 500 generated and 330 evaluated cases. Their eligible counts were 270 and 260. The harness checks those counts against direct enumeration and fast-check 4.11.0 with counters around two `pre` calls. Native `statistics()` reports 50.00% for each generated category. It prints counts as percentages through a logger. [fast-check `statistics`](https://fast-check.dev/docs/api/functions/statistics/)

The timed workload processes 40,000 fixture draws per batch. The fast-check arm uses one additional successful sentinel per check to consume the exact input sequence under its valid-run budget. Its counters give the same stage counts. FluentCheck also computes exact intervals and completes the structured coverage report.

| Runtime | FluentCheck at `e247882` | FluentCheck with stages | fast-check with manual counts |
| --- | ---: | ---: | ---: |
| Node 26.13.1 | 63.1 ms | 68.4 ms | 31.3 ms |
| Node 24.23.0 | 59.5 ms | 65.8 ms | 29.6 ms |

The profiles put precondition exceptions and asynchronous statistics context among the largest costs. Coverage bookkeeping runs only for a coverage check, and compiles the table category offsets once per traversal. Generated frequency uses the same declaration counts for the report and interval, even when another classification reuses its label.

## Coverage monitoring

The fixed cap is 256 draws. With a look after every draw, the requested 5% error allowance becomes `0.05 / 256` per two-sided interval. All-hit and zero-hit sequences reach a verdict at draw 14 for a 50% target. An alternating sequence reaches the cap inconclusive. The harness feeds the same inputs to fast-check `sample()` and checks the same stopping points with independent binomial probability accumulation. A separate unit test sums first-crossing probabilities exactly at the null boundary, accounting for earlier decisions.

The first monitoring profile computed two inverse beta functions per look. The shipped path evaluates binomial tails at the declared thresholds and computes the interval to verify a potential stop and to produce the final report. This preserves the stopping points in the benchmark. Median process CPU milliseconds for batches of 40 complete, 256-draw boundary checks follow.

| Runtime | Invert intervals at every look | Check binomial tails first | Fixed sample | fast-check and exact reference |
| --- | ---: | ---: | ---: | ---: |
| Node 26.13.1 | 20.5 | 11.4 | 5.8 | 3.8 |
| Node 24.23.0 | 18.8 | 11.3 | 6.0 | 3.1 |

The fast-check arm samples the same fixture and runs the external binomial oracle. The FluentCheck arms retain stage counts, intervals, and the property result. The fixed arm checks one interval when the sample is complete. Less frequent planned looks do less work and spend more of the error allowance at each look.

## Coverage-guided tree search

The broad assessment saw three locally ordered trees in 1,024 generated draws. The observed 0.29% and exact 95% interval of 0.0605% to 0.8538% fell below the declared 5% target. The same explicit inputs in fast-check `statistics()` printed 0.29%. The fixture's full domain has 21 locally ordered trees among 2,703, or about 0.78%. The assessment is separate from discovery and the two phases retain their own results.

The guided policy tries up to 24 broad draws, then up to eight locally ordered draws. Both libraries have a 32-draw cap, use the same finite supports, and stop on the first failure. FluentCheck uses the coverage verdict to select the allocation. The fast-check harness applies the same allocation explicitly. The report compares broad and guided detection across seeds 1 through 64. It replays each found guided failure using FluentCheck's concrete input evidence or fast-check's seed and path. [Guidance example](../../examples/fast-check/search-tree-guidance.ts)

| Policy | FluentCheck detections | FluentCheck predicate calls | fast-check detections | fast-check predicate calls |
| --- | ---: | ---: | ---: | ---: |
| Broad | 7/64 | 1,915 | 7/64 | 1,922 |
| Coverage-guided | 63/64 | 1,562 | 64/64 | 1,558 |

The passing workload measures 1,280 discovery draws per batch. The fast-check benchmark precomputes the finite tree corpora and samples from them. FluentCheck constructs sampled trees through the recursive generator. This timing includes the cost of those different generator choices.

| Runtime | FluentCheck broad | FluentCheck guided | fast-check broad | fast-check guided |
| --- | ---: | ---: | ---: | ---: |
| Node 26.13.1 | 4.3 ms | 5.7 ms | 2.3 ms | 1.9 ms |
| Node 24.23.0 | 4.1 ms | 5.4 ms | 1.6 ms | 2.1 ms |

The tree generation profile shows record creation and recursive size calculations in FluentCheck. Reusing the immutable domain definitions reduced construction work between trials. Detection counts matched the uncached benchmark and every guided failure replayed. Broad assessment was timed separately at about 51.4 ms on Node 26 and 49.9 ms on Node 24 per batch of 20 assessments. Neither discovery result contributes draws to the assessment interval.

## Reproduce

From the repository root, install the locked dependencies with `npm ci` and prepare the pinned comparison package and baseline build.

```sh
comparison_dir=$(mktemp -d)
npm install --prefix "$comparison_dir" --no-save --ignore-scripts fast-check@4.11.0
baseline=$(mktemp -d)
git archive e247882 src package.json tsconfig.json | tar -x -C "$baseline"
ln -s "$PWD/node_modules" "$baseline/node_modules"
npm run build --prefix "$baseline"
node --cpu-prof --cpu-prof-dir="$baseline" --import tsx scripts/benchmark-statistical-guidance.mjs \
  confidence "$comparison_dir" "$baseline/dist/index.js"
node --cpu-prof --cpu-prof-dir="$baseline" --import tsx scripts/benchmark-statistical-guidance.mjs \
  coverage "$comparison_dir" "$baseline/dist/index.js"
node --cpu-prof --cpu-prof-dir="$baseline" --import tsx scripts/benchmark-statistical-guidance.mjs \
  monitor "$comparison_dir"
node --cpu-prof --cpu-prof-dir="$baseline" --import tsx scripts/benchmark-statistical-guidance.mjs \
  guided "$comparison_dir"
```
