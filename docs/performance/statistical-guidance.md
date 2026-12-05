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
```
