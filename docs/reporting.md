# Reporting, Progress, and Statistics Aggregation

FluentCheck separates core test execution from reporting and logging. This makes it easy to:

- Use `.check()` purely as a data API
- Log statistics to the console or a custom logger
- Plug in custom progress and result reporters
- Experiment with alternative statistics aggregation strategies

## Using `check()` as a data API

By default, `check()` has no reporting side effects. If you don’t pass any reporting options, it simply returns a `FluentResult`:

```typescript
const result = fc.scenario()
  .forall('x', fc.integer(0, 10_000))
  .then(({x}) => x >= 0)
  .check() // no progress callbacks, no logging

result.assertComplete()
result.assertSatisfiable()
console.log(result.outcome, result.statistics.testsRun) // 'sampled-pass', 1000
```

No console output is produced unless you explicitly enable logging options.

Read `result.outcome` to distinguish a sampled pass, witness, counterexample, exact decision, or exhausted search. `result.completion` distinguishes completed and exhausted runs. `result.reason` describes exhaustion or a counterexample, and `statistics.testsRun` and `skipped` give the test counts. A sampled universal run can retain `satisfiable: true` when stopped early for compatibility. Use `assertComplete()` when the caller requires a completed run. `assertNotSatisfiable()` accepts a concrete counterexample or an exact refutation. `assertCounterExample()` requires a concrete assignment that falsifies the property. [Exact search outcomes](customizable-strategies.md#finite-domain-search)

## Replaying a quantified result

`result.evidence` gives TypeScript a discriminant in `kind`. A concrete counterexample exposes all quantified inputs. An exact refutation or proof exposes the decisive leading bindings as a partial record. The binding record is a shallow snapshot. Exhaustion carries a reason. Exact search also identifies an unsupported binding or the limit it reached when available.

```typescript
const scheduler = fc.scenario()
  .config(fc.strategy().withExhaustive().withSampleSize(6))
  .forall('jobs', fc.tuple(fc.integer(1, 2), fc.integer(1, 2)))
  .exists('worker', fc.integer(0, 1))
  .then(({jobs, worker}) => jobs[worker] === 1)

const failure = scheduler.check().evidence
if (failure.kind === 'proven-fail') {
  console.log(failure.bindings.jobs) // [2, 2]
  scheduler.replay(failure, {maxTests: 2}).assertNotSatisfiable()
}
```

Replay fixes the saved inputs and preserves the declaration order and roles of the quantifiers. It checks the restricted scenario in exact mode, using the scenario's remaining domains and rerunning the setup and assertions. The returned verdict applies to that restricted branch. A concrete counterexample can be replayed even when its original generators were sampled. A proof replay needs a finite enumeration for every binding that remains free. `maxTests` overrides the evaluation limit for that replay. A replay budget of one in the example yields `exhausted`.

Save either the evidence itself or a regression fixture containing the same `kind` and `bindings`. Use the same quantified names, roles, and stable property and domains to reproduce the original branch. Replay takes the supplied values as fixed inputs without rediscovering them in their original generators. Choose a storage format that preserves the values in use. For example, preserve a property with value `undefined` as present when saving that binding. [Inferred input and evidence types](chained-type-inference.md)

## Logging statistics

Statistics reporting is implemented via `ResultReporter` implementations:

- `NoopResultReporter` – default when `logStatistics` is not enabled
- `ConsoleStatisticsReporter` – uses `FluentReporter.formatStatistics` and writes to `console`
- `LoggerStatisticsReporter` – sends structured `LogEntry` objects to a `Logger`

The mapping from `CheckOptions` to reporters is:

- `logStatistics` false/undefined → `NoopResultReporter`
- `logStatistics` true and `logger` undefined → `ConsoleStatisticsReporter`
- `logStatistics` true and `logger` defined → `LoggerStatisticsReporter`
- Any mode with `Verbosity.Quiet` → no statistics output

```typescript
// Console statistics (default logger)
fc.scenario()
  .config(fc.strategy().withDetailedStatistics())
  .forall('x', fc.integer())
  .then(({x}) => x >= 0)
  .check({logStatistics: true}) // formatted report printed to console

// Structured statistics via custom logger
const logger: fc.Logger = {
  log(entry) {
    if (entry.message === 'statistics') console.log(entry.data?.['statistics'])
  }
}

fc.scenario()
  .config(fc.strategy().withDetailedStatistics())
  .forall('x', fc.integer())
  .then(({x}) => x >= 0)
  .check({logStatistics: true, logger})
```

Verbosity controls how much detail is included:

- `Verbosity.Quiet` – no statistics output
- `Verbosity.Normal` – summary only
- `Verbosity.Verbose` – detailed statistics
- `Verbosity.Debug` – detailed statistics plus histograms

### Coverage Reporting

`checkCoverage()` verifies targets declared with `cover` and `coverTable` using independent universal draws. Each entry in `statistics.coverageResults` gives the observed generated percentage, an exact binomial confidence interval, a `status` of `met`, `missed`, or `inconclusive`, and coverage stage counts when available. The `satisfied` flag is true for `met`.

```typescript
const result = fc.scenario()
  .forall('n', fc.integer(-10, 10))
  .cover(40, ({n}) => n < 0, 'negative')
  .then(({n}) => n + 0 === n)
  .checkCoverage({confidence: 0.99, throwOnMiss: false, seed: 42})

for (const entry of result.statistics.coverageResults ?? []) {
  console.log(entry.label, entry.status, entry.counts)
}
result.assertComplete()
result.assertSatisfiable()
result.assertCoverage()
```

Result reporters receive the completed coverage entries. A default confirmed miss throws `CoverageError` with the full report and any property counterexample in `.result`. The text and Markdown formatters display the coverage stages and JSON preserves the structured statistics. [Sampling and interval assumptions](statistical-confidence.md#coverage-targets)

### Events and targets

Call `event()` to count a label for an evaluated case. Call `target()` to record a numeric observation. The result reports summaries under `events` and `targets`.

```typescript
const result = fc.scenario()
  .forall('items', fc.array(fc.byte(), 0, 8))
  .then(({items}) => {
    if (items.length === 0) fc.event('empty')
    fc.target(items.length, 'length')
    return items.length <= 8
  })
  .check({seed: 42})

console.log(result.statistics.events, result.statistics.targets)
```

## Progress reporting

Progress reporting is implemented via `ProgressReporter` implementations:

- `NoopProgressReporter` – default when no progress options are provided
- `CallbackProgressReporter` – wraps `CheckOptions.onProgress`
- `ThrottlingProgressReporter` – decorates another reporter and enforces interval/time-based throttling

`ProgressInfo` has the shape:

```typescript
interface ProgressInfo {
  testsRun: number
  totalTests?: number
  percentComplete?: number
  testsPassed: number
  testsDiscarded: number
  elapsedMs: number
  currentPhase: 'exploring' | 'shrinking'
}
```

The default mapping from `CheckOptions` to progress reporters is:

- `onProgress` undefined → `NoopProgressReporter`
- `onProgress` defined → `ThrottlingProgressReporter` wrapping a `CallbackProgressReporter`. The update frequency is controlled by `progressInterval`.

```typescript
// Simple textual progress updates
fc.scenario()
  .config(fc.strategy().withSampleSize(10_000))
  .forall('x', fc.integer())
  .then(({x}) => x + 0 === x)
  .check({
    onProgress(progress) {
      if (progress.percentComplete !== undefined) {
        process.stdout.write(
          `\r${progress.testsRun}/${progress.totalTests} ` +
          `(${progress.percentComplete.toFixed(1)}%)`
        )
      }
    },
    progressInterval: 500 // every 500 tests (or 1s by default)
  })
```

Errors thrown from the progress callback are caught and reported via the configured `Logger` (if any) and do not interrupt test execution.

## Statistics aggregation

Statistics aggregation is handled by the `StatisticsAggregator` abstraction. The default implementation is `DefaultStatisticsAggregator`.

`FluentCheck.check()` passes the exported `StatisticsAggregationInput` to the aggregator. The default aggregator uses the explorer's observed pass and discard counts when available, computes label and event percentages, and carries through collected details. A quantified refutation can involve many predicate evaluations. Use `outcome` or `evidence.kind` to interpret the result. `checkCoverage()` adds coverage results after aggregation. [Aggregator source](../src/statisticsAggregator.ts)

## Replacing `DefaultStatisticsAggregator`

For experimental statistics behavior, you can provide a custom aggregator via `CheckOptions.statisticsAggregator`:

```typescript
class MyAggregator implements fc.StatisticsAggregator {
  constructor(
    private readonly inner: fc.StatisticsAggregator = new fc.DefaultStatisticsAggregator()
  ) {}

  aggregate(input: fc.StatisticsAggregationInput): fc.FluentStatistics {
    const stats = this.inner.aggregate(input)
    // Example: round percentages for display-only use
    if (stats.labelPercentages !== undefined) {
      const roundedPercentages: Record<string, number> = {}
      for (const key of Object.keys(stats.labelPercentages)) {
        roundedPercentages[key] = Math.round(stats.labelPercentages[key]!)
      }
      return {...stats, labelPercentages: roundedPercentages}
    }
    return stats
  }
}

const result = fc.scenario()
  .config(fc.strategy().withDetailedStatistics())
  .forall('x', fc.integer())
  .then(({x}) => x >= 0)
  .check({statisticsAggregator: new MyAggregator()})
```

Custom aggregators should remain pure and preserve the core invariants of `FluentStatistics`, but can freely change how derived metrics are computed.

## Advanced reporter customization

For advanced use cases (custom UIs, dashboards, or deep integration with other tooling), `check()` exposes factory hooks:

```typescript
fc.scenario()
  .forall('x', fc.integer())
  .then(({x}) => x >= 0)
  .check({
    // Customize or replace the progress reporter
    progressReporterFactory: ({options, logger, defaultFactory}) => {
      const base = defaultFactory(options, logger)
      return {
        onProgress(progress) {
          console.log('Progress', progress.testsRun)
          base.onProgress(progress)
        },
        onFinal(progress) {
          console.log('Finished', progress.testsRun)
          base.onFinal(progress)
        }
      }
    },

    // Customize or replace the result reporter
    resultReporterFactory: ({options, effectiveVerbosity, logger, defaultFactory}) => {
      const base = defaultFactory(options, effectiveVerbosity, logger)
      return {
        onComplete(result) {
          console.log(JSON.stringify(result.statistics))
          base.onComplete(result)
        }
      }
    }
  })
```

These factories receive:

- The original `CheckOptions`
- The effective verbosity and logger
- A `defaultFactory` function that reproduces FluentCheck’s built-in behavior

This lets you layer additional behavior on top of the defaults or completely replace them, while keeping the core check orchestration unchanged.
