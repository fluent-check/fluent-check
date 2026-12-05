# Change: Draw fresh tuples for universal checks

> **GitHub Issue:** [#506](https://github.com/fluent-check/fluent-check/issues/506)

## Why

Nested exploration allocates about `sampleSize ** (1 / bindings)` draws to each binding. A check with three bindings and a budget of 1,000 evaluates 729 combinations of nine draws per binding. A failure that depends mainly on one binding gets only nine opportunities to appear.

## What Changes

- Use `TupleSamplingExplorer` by default for scenarios with multiple universal bindings.
- Keep nested evaluation for existential scenarios and the existing single-binding sampler.
- Preserve generator provenance and use whole tuples for deduplication. Bound corner tuples independently of the number of bindings.
- Retain `withNestedExploration()` for callers who need the previous sampling schedule. `withTupleExploration()` restores default explorer selection.

## Impact

The default multi-binding sample sequence changes, including for recorded seeds. Seed replay remains deterministic within a given strategy. The evaluator, shrinking rules, and quantifier order remain part of the same scenario contract.
