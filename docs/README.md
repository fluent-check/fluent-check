# FluentCheck documentation

Start with the [installation and quick start](../README.md). These guides describe the maintained `main` branch.

| Task | Guide |
| --- | --- |
| Write properties, choose a shorthand, or reuse a template | [Fluent API](fluent-api.md) |
| Build test data and constrain generators | [Composable arbitraries](composable-arbitraries.md) |
| Model setup, effects, and preconditions | [Given–When–Then](given-when-then.md) |
| Understand what TypeScript infers | [Chained type inference](chained-type-inference.md) |
| Choose sampling or finite-domain proof | [Quantifiers](quantifiers.md) · [Strategies](customizable-strategies.md) |
| Interpret a result, replay evidence, or configure logging | [Reporting and replay](reporting.md) |
| Find smaller counterexamples and use corner cases | [Shrinking](smart-shrinking.md) · [Corner cases](corner-case-prioritization.md) |
| Measure input coverage or a pass rate | [Classification and coverage](test-case-classification.md) · [Confidence and coverage](statistical-confidence.md) |
| Build, test, and profile the library | [Contributing](../CONTRIBUTING.md) · [CI and packaging](actions.md) · [Profiling tools](../scripts/README.md) |

The [roadmap](roadmap.md) records delivered features and remaining work. The [library comparison](fluentcheck-comparison.md) and [runner profiles](performance/runner-profile.md) tie claims to repeatable probes.

The [advanced fast-check ports](research/fast-check-ports.md) compare recursive generators, stateful command traces, and asynchronous scheduling with equivalent headless FluentCheck examples.

The [symmetry study](research/search-symmetry.md) measures representative domains for trees and schedules and checks when those reductions preserve the original proof.

The [scheduler study](research/quantified-scheduling.md) includes experiments with dependent finite domains and constraint lowering. Those solvers run as benchmark prototypes. The [evidence archive](evidence/README.md), [API ergonomics study](research/fluent-api-ergonomics/README.md), and [performance baseline](performance/baseline-report.md) document the methods and results from the versions studied.
