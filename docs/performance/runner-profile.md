# Runner performance

The comparison uses baseline commit `e3a01b3` on an Apple M1 Pro with Node 24.23.0 and 26.13.1. The benchmarks run compiled JavaScript, warm up each workload, and use seven timed batches with the same seed sequence in both builds. CPU profiles were captured separately from the wall-time comparison. Evaluation counts, outcomes, examples, and reported statistics matched in all nine workload pairs. A separate replay matched 4,800 complete array and union picks, their provenance, and the subsequent RNG values.

| Workload | Checks per batch | Node 26 median ms | Node 24 median ms |
| --- | ---: | ---: | ---: |
| Union of filtered and mapped inputs | 32 | 235.8 → 43.0 | 245.1 → 44.0 |
| Event reporting | 8 | 350.2 → 285.0 | 485.4 → 291.8 |
| Target reporting | 32 | 224.1 → 176.7 | 223.1 → 173.7 |

Each union check evaluates 2,000 inputs. The baseline CPU profile spent most of its time in jStat's beta functions. Branch selection needs the point estimate from each component. It now gets that value through filters and mappings without computing confidence intervals. The size estimates still respond to observations as the run progresses. Custom size methods and the intervals returned by `size()` remain available.

The event workload makes two calls to the same event per test case and reports another event on about half the cases. Consecutive case indices now share one stored range. The collector keeps a set for other indices, including out-of-order calls. In the separate retained-heap probe, a forced GC before checking and again inside the 100,000th evaluation showed 4,004,104 bytes of median heap growth before and 1,374,264 bytes after. This measurement includes the live check and reporting state.

The target workload records 20,000 observations per check. Its profile showed time in streaming quartiles and reservoir sampling. The collector now updates only the running maximum, observation count, and mean that appear in the result.

## Array generation

Array generation can fill the output arrays as it draws fresh pick records from built-in integer and mapped generators. Custom pick methods and batch samplers keep their batch behavior. The interleaved comparison alternates which build runs first in a shared process. It uses ten batches of 60 checks per build with 120,000 predicate evaluations per batch.

| Runtime | CPU ms per batch | Wall ms per batch |
| --- | ---: | ---: |
| Node 26 | 154.1 → 137.3 | 152.3 → 136.6 |
| Node 24 | 151.8 → 135.4 | 151.6 → 135.8 |

The first array prototype used preallocated buffers and produced noisy wall timings under competing machine load. The final version uses packed arrays and showed about 11% lower process CPU time on both supported runtimes.

## Controls

Scalar sampling, tuple sampling, exact finite search, coverage checks, and filtered shrinking were measured alongside the changed workloads. Median times moved by at most about 5% in the compared runs. The shrinking workload found the minimum counterexample in the same 1,372 of 1,400 measured checks. CPU profiles still place asynchronous statistics scoping near the top in scalar, tuple, and exact exploration. Each predicate evaluation keeps its own async context.

## Reproduction

Build the baseline and working version with the same locked dependencies.

```sh
baseline=$(mktemp -d)
git archive e3a01b3 | tar -x -C "$baseline"
ln -s "$PWD/node_modules" "$baseline/node_modules"
npm run build --prefix "$baseline"
npm run build
```

The first path supplies the baseline. Omitting the path uses the current build. The third argument on the arrays command enables the interleaved comparison.

```sh
node scripts/benchmark-runner.mjs unions "$baseline/dist/index.js"
node scripts/benchmark-runner.mjs unions
node scripts/benchmark-runner.mjs arrays "$baseline/dist/index.js" "$PWD/dist/index.js"
node --expose-gc scripts/benchmark-runner.mjs event-heap "$baseline/dist/index.js"
node --expose-gc scripts/benchmark-runner.mjs event-heap
node --cpu-prof --cpu-prof-dir="$baseline" scripts/benchmark-runner.mjs targets
```

The script also accepts `scalar`, `tuples`, `exact`, `coverage`, `shrinking`, and `events`. [Benchmark harness](../../scripts/benchmark-runner.mjs)

## Fully bound filtered shrinking

This comparison isolates the change from `c216183` to `0980090`. Once all quantifiers are bound during shrinking, the runner evaluates the candidate assignment once. The experiment uses Node 26.13.1, checks `x < 102` over even integers from 0 through 1,000, and gives both builds an exploration budget of 200 and a shrink budget of 200 candidates. The minimum failing value is `102`. Each build checks seeds 0 through 119 in each of seven measured batches after 40 warm-up checks. This is a separate experiment from the earlier point-estimate optimization. [Shrink evaluation](../../src/strategies/Shrinker.ts) · [Earlier measurement](../roadmap.md#1-make-outcomes-and-shrinking-trustworthy)

| Sampling | Runs reaching `102`, before → after | Shrink predicate calls, before → after | Filter calls per build |
| --- | ---: | ---: | ---: |
| With replacement | 588/840 → 588/840 | 10,737,146 → 126,889 | 916,272 |
| Without replacement | 819/840 → 819/840 | 90,979 → 90,979 | 6,222,965 |

For each sampling policy, both builds returned the same counterexample, exploration count, and shrink candidate count for every trial. All four sets of 840 checks took 889 exploration predicate calls each. The with-replacement comparison isolates repeated evaluations after a candidate was selected. Without replacement, verifying a fully bound candidate already took one predicate call. The search for distinct candidates made more filter calls and reached the minimum more often in this fixture.

The predicate counter increments in the assertion callback. Subtract `statistics.testsRun` to isolate calls made during shrinking. `statistics.shrinking.candidatesTested` counts candidate attempts, while the filter callback counter also includes values rejected before a candidate reaches the assertion. The measurement starts with the check, excluding arbitrary construction.

### Reproduce the call counts

Run these commands from the repository root after installing the locked dependencies with `npm ci`.

```sh
bench_dir=$(mktemp -d)
for ref in c216183 0980090; do
  mkdir "$bench_dir/$ref"
  git archive "$ref" src package.json tsconfig.json | tar -x -C "$bench_dir/$ref"
  ln -s "$PWD/node_modules" "$bench_dir/$ref/node_modules"
  npm run build --prefix "$bench_dir/$ref" || exit
done

node --input-type=module - "$bench_dir" <<'JS'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'

for (const revision of ['c216183', '0980090']) {
  const fc = await import(pathToFileURL(`${process.argv[2]}/${revision}/dist/index.js`))
  for (const dedup of [false, true]) {
    const totals = {revision, dedup, minima: 0, exploration: 0, shrink: 0, filter: 0}
    let propertyCalls = 0
    let filterCalls = 0
    const strategy = fc.strategy().withSampleSize(200).withShrinking(200)
    if (dedup) strategy.withoutReplacement()
    const scenario = fc.scenario().config(strategy)
      .forall('x', fc.integer(0, 1000).filter(x => { filterCalls++; return x % 2 === 0 }))
      .then(({x}) => { propertyCalls++; return x < 102 })

    for (let seed = 0; seed < 40; seed++) scenario.check({seed})
    for (let batch = 0; batch < 7; batch++) {
      for (let seed = 0; seed < 120; seed++) {
        propertyCalls = 0
        filterCalls = 0
        const result = scenario.check({seed})
        assert.equal(result.outcome, 'counterexample')
        if (result.example.x === 102) totals.minima++
        totals.exploration += result.statistics.testsRun
        totals.shrink += propertyCalls - result.statistics.testsRun
        totals.filter += filterCalls
      }
    }
    console.log(totals)
  }
}
JS
```
