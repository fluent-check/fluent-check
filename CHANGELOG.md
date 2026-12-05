# Changelog

This file summarizes unreleased changes on the maintained branch. The [roadmap](docs/roadmap.md) has the associated benchmarks, evidence, and release status.

## Unreleased

### Added

- Exact search over explicitly enumerable finite domains, with mixed universal and existential quantifiers.
- Typed evidence for concrete counterexamples, witnesses, exact decisions, and exhausted searches. Replay can recheck a saved assignment or exact proof prefix.
- Positional properties accept fixed primitive inputs alongside arbitraries, retain the literal types in callbacks and evidence, and accept `check({seed})`.
- `givenValue()` binds a fixed function value. Type predicates narrow arbitraries through `filter()` and `suchThat()`.

### Changed

- The package requires Node.js 24 or later and ships as ESM, compiled to ES2024. CI verifies the packed library on Node.js 24 and 26.
- Ordinary multi-input universal checks sample complete tuples. Mixed quantifiers preserve nested evaluation order. The default seeded RNG and wide-integer sampling changed, so historical seeds need the version that recorded them.
- Confidence and coverage use independent universal draws. Coverage distinguishes met, missed, and inconclusive targets.
- Classification callbacks receive quantified inputs. Derived fixtures become available in setup and assertions.
- Filter rejection work has fixed limits. Check-local observations start from the same initial state on seeded replay.

### Research

The scheduler and allocator studies evaluate the shipped exact runner. Dependent finite domains and interval precedence lowering are benchmark prototypes. [Scheduler study](docs/research/quantified-scheduling.md) · [Runner performance](docs/performance/runner-profile.md)
