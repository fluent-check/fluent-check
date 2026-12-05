# Change: Stream universal test cases

> **Related GitHub issue:** [#506](https://github.com/fluent-check/fluent-check/issues/506)

## Why

The universal runner generates its entire sample before executing the first case. An immediate counterexample or a strict iteration cap can leave nearly all generated values unused.

## What Changes

- Draw single inputs and complete tuples on demand using the selected bias and deduplication policy.
- Preserve the existing batch sampler interface for custom implementations and nested execution.
- Keep cached batches separate by sampling policy and isolate one-check seed overrides from the configured strategy.
