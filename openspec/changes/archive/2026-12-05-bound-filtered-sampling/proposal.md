# Change: Bound filtered sampling and isolate replay state

> **Related GitHub issue:** [#9](https://github.com/fluent-check/fluent-check/issues/9)

## Why

The filter uses a posterior size estimate to decide when to stop rejecting candidates. A wide generator can spend practically unbounded time in constructor warmup. Updates to the same estimate also affect branch weights in later seeded checks.

## What Changes

- Limit warmup to ten candidate inputs and bound rejection work across filters nested inside a draw.
- Start built-in checks from the deterministic initial estimates. Isolate nested checks and preserve the filter's cumulative estimate for inspection outside checks.
- Preserve the tighter rejection limit on shrinking and the observed-boundary feature's one-candidate priority.
