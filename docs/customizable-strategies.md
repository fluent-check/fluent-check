# Customizable Testing Strategies

Strategies control how scenarios explore inputs, shrink failures, and collect statistics. FluentCheck separates strategy configuration from property definitions so you can reuse the same execution plan across tests.

## What You Can Configure

`FluentStrategyFactory` (returned by `fc.strategy()` or the presets under `fc.strategies`) exposes:

- `withSampleSize(n)` – configured exploration budget (default 1,000)
- `withTupleExploration()` – draw fresh universal inputs on demand (default)
- `withNestedExploration()` – use the original Cartesian product of per-binding samples
- `withExhaustive()` – decide a property by visiting explicit finite domains in quantifier order
- `withoutReplacement()` – dedupe generated values
- `withBias()` – prioritize corner cases
- `usingCache()` – reuse batch samples within the same sampling policy
- `withShrinking(shrinkSize?)` – enable per-arbitrary shrinking (default 500)
- `withShrinkingStrategy(order)` – select how the shrinker visits candidates across bindings
- `withoutShrinking()` – disable shrinking (faster, less-informative counterexamples)
- `withDetailedStatistics()` – collect per-arbitrary distributions, histograms, and corner-case coverage
- `withVerbosity(level)` – control reporting detail (`Quiet`, `Normal`, `Verbose`, `Debug`)
- `withRandomGenerator(builder, seed?)` – configure the RNG and optional strategy seed
- Confidence-based termination:
  - `withConfidence(level)` – use independent universal draws and stop once the threshold test reaches the target
  - `withMinConfidence(level)` – if confidence is still low at `sampleSize`, continue (requires `withMaxIterations(...)`)
  - `withPassRateThreshold(threshold)` – pass-rate threshold for the one-sided test (default 0.999)
  - `withMaxIterations(count)` – cap property evaluations, including when confidence mode continues past `sampleSize`
  - `withConfidenceCheckInterval(interval)` – how often confidence is evaluated (default 100 tests)

Attach a strategy to any scenario or property with `.config(...)`. The last strategy in the chain wins.

```typescript
import * as fc from 'fluent-check'

const strategy = fc.strategy()
  .withSampleSize(2_000)
  .withBias()
  .withoutReplacement()
  .withShrinking()
  .withDetailedStatistics()
  .withVerbosity(fc.Verbosity.Verbose)

fc.scenario()
  .config(strategy)
  .forall('x', fc.integer())
  .then(({x}) => x + 0 === x)
  .check({ logStatistics: true })
```

Shrinking checks each candidate with a single evaluation when it fixes every quantified input. The same property setup and assertions run for that assignment. When shrinking an earlier input leaves other quantifiers open, the explorer still searches the remaining bindings. The shrink size limits candidate attempts. [Measured example](research/fast-check-ports.md#recursive-search-trees)

## Finite-domain search

`withExhaustive()` supports safe integer ranges, booleans, constants, `oneof`, mapped enumerable domains, and `empty()`. It also supports tuples, records, and unions of those domains. Custom arbitraries can provide `enumerate()`, a restartable iterable of `FluentPick` values that covers the generator's domain. Real ranges with distinct endpoints require sampling. The runner takes `withSampleSize(n)` as its predicate-evaluation limit and also bounds binding visits. It evaluates quantifiers in declaration order and stops traversing a suffix once an empty domain decides it.

```typescript
const result = fc.scenario()
  .config(fc.strategy().withExhaustive().withSampleSize(9))
  .exists('capacity', fc.integer(1, 3))
  .forall('job', fc.integer(1, 3))
  .then(({capacity, job}) => capacity >= job)
  .check()

result.assertComplete()
result.assertExample({capacity: 3})
```

Exact outcomes include `proven-pass` and `proven-fail`. When a single complete assignment supplies the evidence, the result can be a `witness` or `counterexample`. A mixed proof can report the leading existential bindings that witness success or the universal bindings that refute the property. A budget limit, unsupported domain, or decisive skipped tests yield `exhausted` with a `reason`. Use a stable property and stable arbitrary domains for replay.

Read `result.evidence` to distinguish partial proof bindings from a concrete assignment. Use `scenario.replay(evidence)` to recheck the deciding branch. [Exact replay and budget](reporting.md#replaying-a-quantified-result)

## Preset Strategies

`fc.strategies` provides ready-made factories:

| Preset | Sample Size | Random | Dedup | Bias | Cache | Shrink | Use Case |
|--------|-------------|--------|-------|------|-------|--------|----------|
| `default` | 1000 | ✅ | ✅ | ✅ | ✅ | ✅ | General-purpose testing, CI pipelines |
| `fast` | 1000 | ✅ | ❌ | ❌ | ❌ | ❌ | Quick iteration during development |
| `thorough` | 1000 | ✅ | ✅ | ❌ | ✅ | ✅ | Critical code paths, pre-release testing |
| `minimal` | 10 | ✅ | ❌ | ❌ | ❌ | ❌ | Debugging, test setup verification |

Presets return new factories each time, so you can customize them without mutating shared state:

```typescript
// Start from the thorough preset, but collect detailed stats
const strategy = fc.strategies.thorough.withDetailedStatistics().withSampleSize(2000)
```

## Deterministic Runs

The default generator uses xoshiro128**. Supply a custom PRNG when you need to control the sequence:

```typescript
const lcg = (seed: number) => {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

fc.scenario()
  .withGenerator(lcg, 1234) // overrides the RNG used by the strategy
  .forall('x', fc.integer(0, 100))
  .then(({x}) => x + 0 === x)
  .check()
```

`FluentResult.seed` records the seed. Pass it to `check({seed})` with the same strategy and stable generator callbacks to replay a check. The override applies to that invocation. Filter estimates start fresh on each check even when the same arbitrary instance is reused. Changes to the generator or the sampling schedule can change which inputs a seed produces. Use the library revision that recorded a seed to replay a historical counterexample. [Reference generator](https://prng.di.unimi.it/xoshiro128starstar.c)

Checks that contain `exists()` evaluate bindings in quantifier order. Streaming preserves each arbitrary's original picks for shrinking. `withoutReplacement()` deduplicates complete tuples, and `withBias()` prioritizes up to eight corner tuples before random sampling. Samplers that expose batch methods can still supply the input sequence. [Sampling benchmark](roadmap.md#7-stop-generating-when-an-ordinary-check-ends)

## Reporting Controls

- Use `withDetailedStatistics()` to enable per-arbitrary distributions, histograms, and corner-case tracking.
- Use `withVerbosity(...)` plus `check({ logStatistics: true })` to control how much reporting you see.
- You can also supply custom loggers or reporter factories via `CheckOptions` when calling `check()`.
