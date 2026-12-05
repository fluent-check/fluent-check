# Classification and Coverage

FluentCheck can classify and label test cases, collect value distributions, and flag coverage targets that the observed frequencies fall short of supporting.

## Classification and Labeling

Use `classify`, `label`, or `collect` to tag test cases as they run. Labels are counted in `FluentStatistics.labels` and percentages are available in `labelPercentages`.

```typescript
import * as fc from 'fluent-check'

const result = fc.scenario()
  .forall('xs', fc.array(fc.integer(), 0, 10))
  .classify(({xs}) => xs.length === 0, 'empty')
  .label(({xs}) => xs.length < 5 ? 'small' : 'large')
  .collect(({xs}) => xs.length) // captures lengths as string keys
  .then(({xs}) => xs.length >= 0)
  .check({ logStatistics: true }) // statistics now include label counts and percentages

console.log(result.statistics.labels)
console.log(result.statistics.labelPercentages)
```

- `classify(predicate, label)`: increments `label` when the predicate is `true`.
- `label(fn)`: adds one label per test case using the returned string.
- `collect(fn)`: turns a string/number into a label so you can see distributions.

Classification callbacks use quantified values and run before setup or preconditions. Discarded cases contribute to the label totals. A case may contribute several labels, so percentages across labels can add up to more than 100%.

## Coverage Requirements with Confidence

`cover` and `coverTable` declare minimum frequencies. For a completed fixed-budget sample of independent universal draws, `checkCoverage()` calculates a two-sided exact binomial interval for each target. The default confidence level is 95%. [Sampling and interval assumptions](statistical-confidence.md#coverage-targets)

| Status | Decision |
| --- | --- |
| `met` | The lower bound is at least the target. |
| `missed` | The upper bound is below the target. `checkCoverage()` throws. |
| `inconclusive` | The interval still allows frequencies on either side of the target. |

The `satisfied` flag is true only for `met`. A result returned by `checkCoverage()` can contain inconclusive targets.

```typescript
import * as fc from 'fluent-check'

const result = fc.scenario()
  .forall('x', fc.integer(-100, 100))
  .cover(40, ({x}) => x < 0, 'negative')
  .cover(40, ({x}) => x > 0, 'positive')
  .coverTable('parity', { even: 45, odd: 45 }, ({x}) => x % 2 === 0 ? 'even' : 'odd')
  .then(({x}) => x + 0 === x)
  .checkCoverage({ confidence: 0.99 })

// Inspect coverage verification results
for (const entry of result.statistics.coverageResults ?? []) {
  console.log(entry.label, entry.observedPercentage.toFixed(1), entry.status)
}
```

Key details:

- `cover(percentage, predicate, label)`: declares a minimum target frequency of `percentage`% for the given predicate.
- `coverTable(name, categories, getCategory)`: sets multiple labeled targets under `name.*`.
- `checkCoverage({confidence})` evaluates the targets. Returned entries include the observed percentage, the interval, and the status.
