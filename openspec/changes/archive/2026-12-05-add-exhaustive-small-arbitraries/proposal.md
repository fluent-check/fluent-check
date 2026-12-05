# Change: Decide quantified properties over explicit finite domains

> **GitHub Issue:** [#457](https://github.com/fluent-check/fluent-check/issues/457)

## Why

A failed sampled search establishes that its attempted cases did not decide the property. Many allocation tests instead need a witness, a refutation, or explicit exhaustion at a known budget.

## What Changes

- Add a restartable `Arbitrary.enumerate()` contract for explicit finite domains. Start with integers with safe bounds, constants, booleans, `oneof`, mapped enumerations, and the empty domain.
- Add opt-in `withExhaustive()` search with quantifier order, short-circuit evaluation, and bounded leaf and binding visits.
- Report exact decisions separately from sampled passes and budget exhaustion. Preserve concrete witnesses and counterexamples where available.
- Check all Boolean truth tables for three bindings against an independent reduction and pilot the feature on a two-worker allocator.
