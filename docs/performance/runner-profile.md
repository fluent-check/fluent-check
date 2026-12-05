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
