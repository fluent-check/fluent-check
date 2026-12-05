# Shrinking witnesses and counterexamples

After a check finds a concrete counterexample, a configured shrinker searches for simpler inputs that still falsify the property. Witness shrinking looks for simpler bindings that still satisfy the scenario. This is a bounded search through the candidates offered by the arbitraries.

```typescript
import * as fc from 'fluent-check'

const result = fc.scenario()
  .config(fc.strategy().withShrinking(500))
  .forall('n', fc.integer(0, 100))
  .then(({n}) => n < 10)
  .check({seed: 42})

result.assertCounterExample({n: 10})
```

The default strategy enables shrinking. A fresh `fc.strategy()` enables it when you call `withShrinking()`. Use `withoutShrinking()` to keep the discovered case.

## How candidates are checked

The per-arbitrary shrinker works with the original picks, which allows mapped arbitraries to shrink before applying the mapping again. Filtered candidates are checked against the filter. When a witness needs a quantified suffix, the shrinker rechecks that suffix before accepting the smaller binding.

A mixed `proven-fail` can carry a partial refuting prefix. Replay fixes that prefix and checks the remaining search in exact mode with shrinking disabled. [Typed replay](reporting.md#replaying-a-quantified-result)

## Shrinking order and limits

- `sequential-exhaustive` is the default order when shrinking is enabled. It tries candidates per binding in order.
- `round-robin` interleaves candidate work across bindings. Enable it with `withShrinkingStrategy('round-robin')`.
- `delta-debugging` is the third selectable round strategy.

The shrinking budget caps attempts and rounds. The result can include attempt counts and successful rounds. The smallest result depends on the generator, the search order, and the remaining budget. [Strategy configuration](customizable-strategies.md) · [Shrinking strategy study](evidence/shrinking-strategies-comparison.md)

`withPatternShrinking()` is experimental and opt-in. It prioritizes candidates using filter observations. The study records workloads where the heuristic helps and where it misses good candidates. [Candidate prioritization experiments](research/shrink-candidate-prioritization.md)
