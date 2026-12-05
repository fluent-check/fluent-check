# Prioritizing shrink candidates with observed patterns

Study H5-F explored whether ideas from Monte Carlo Tree Search could help FluentCheck find simpler counterexamples. Its prototype varies the relative weights of two integer ranges using filter rejections or confidence in an inferred boundary. The proposed multi-path tree search remained a research direction. The useful part is prioritizing candidates under a fixed budget while preserving the original shrink order and candidate space.

`strategy().withPatternShrinking()` is opt-in. It can suggest one observed boundary value per shrinking round when that value lies in the underlying shrink domain and is strictly simpler. The filter checks the suggestion before use, and ordinary candidates remain available. Each pick from a shrunken filter can test up to 128 candidates. The shrinker replays the property before it accepts any replacement. [Filtered arbitrary](../../src/arbitraries/FilteredArbitrary.ts)

## What the prototype demonstrated

The regular runner re-evaluates the property before accepting a counterexample. In a seeded check of `x < 80` with generator filter `x > 50`, the experimental generator returned `80`, which satisfies the filter and still fails the property. Four reproducible probes exposed weaknesses in how candidates were proposed. [Counterexample acceptance](../../src/strategies/Shrinker.ts)

| Probe | Observed behavior |
| --- | --- |
| A lower threshold filter `x > -80`, with `-80` observed to fail, `-79` through `-75` observed to pass, and a starting value of `-30` | The hybrid proposed `-79`. The regular integer ordering requires a strictly smaller absolute value. The experimental filtered wrapper accepted `-79` as a shrink because it used the generic check for different values. |
| The filter `x > 50`, with observations on both sides of the boundary and a starting value of `93` | The upper sampling range included `93` itself. The normal runner's equality check rejects that candidate. The H5-F study loop could count it as a successful shrink. |
| The filter `x === 1 || x >= 50`, with `49` observed to fail, `50` through `54` observed to pass, and a starting value of `80` | The apparent threshold led the hybrid to exclude `1`. The observations were also consistent with a smaller, isolated valid value. |
| A filter accepting only `13` and `80`, shrinking from `80` with pattern recognition disabled | The candidate range included `13`, but its corner cases were `0`, `20`, `39`, `40`, `60`, and `79`. The fallback returned an empty arbitrary after all six were rejected. The regular filtered arbitrary used the same shortcut at the time. |

For the synthetic `x > 50` benchmark, fixed weights reached `51` in 57 of 100 trials, pattern recognition alone in 71, and the hybrid in 65. The harness used `29` as the expected minimum for `x < 30 || x > 70` over `0..100`, although the minimum is `0`. Recounting the raw results against `0` gives 72 of 100 for fixed weights, 71 for the adaptive-only configuration, 72 for pattern recognition alone, and 69 for the hybrid. In the adaptive-only run the integer generator received no rejection feedback from the filter. The reported rejection count also excludes candidates discarded inside the filter. These results describe the prototype and harness as recorded. [H5-F raw results](../evidence/raw/h5f-mcts-shrinking.csv)

## A viable search design

1. **Keep the original counterexample as the incumbent.** Accept a replacement only if it meets the generator constraints, is strictly simpler under the arbitrary's ordering, and reproduces the failure when evaluated. For integers, use the same magnitude ordering as the integer arbitrary. Apply the same checks after combining a candidate with the other inputs. Record the accepted value and replay information. [Integer ordering](../../src/arbitraries/ArbitraryInteger.ts) · [Current shrink loop](../../src/strategies/Shrinker.ts)
2. **Use learned patterns to choose what to try first.** Keep the ordinary candidate source available even when a boundary looks plausible. For example, favor `50` after seeing `49` rejected and `50` accepted, while continuing to sample the region below `49`. Reserve some of the evaluation budget for the ordinary candidate source so rejection or repeated suggestions on the preferred path cannot consume it all. Deduplicate candidates before evaluation where the arbitrary has reliable equality. A region can be discarded after an exact argument or exhaustive verification establishes that it contains no eligible improvement.
3. **Make the stopping condition explicit.** At a budget limit, return the best verified counterexample found and record the reason for stopping. On a finite ordered domain, a minimum can be certified by exhausting every strictly smaller eligible value, or by an independent proof that the search can safely skip the remaining values. A run of rejected samples, including all available corner cases, supplies evidence for search prioritization.

For a first experiment, use one bounded integer input and one incumbent. Compare the ordinary shrinker with the same shrinker plus prioritized candidates, using identical starting counterexamples, seeds, and predicate-evaluation budgets. Exercise positive and negative thresholds, sparse and disjoint filters, and cases where an admissible input passes the property. Use exhaustive enumeration as an oracle on small domains. Measure evaluations to the first strict improvement, size of the final counterexample, and whether any accepted step violated the filter, integer ordering, or original failure. Count rejections inside the filter and report setup separately. Show a repeatable improvement on these checks before trying a multi-path search.

## Equal-budget experiment

The harness starts from the same failing value in each mode and uses the library's shrink candidate sources. An exhaustive scan of the original bounded integer domain supplies the true minimum. The harness tests up to eight candidates per run. It rechecks generator membership, strictly smaller magnitude, and the property before retaining any candidate. The reserved variant tries the ordinary source first and alternates sources when they produce candidates. Setup calls, rejections inside the generator, property evaluations, and evaluations to the first improvement are counted separately.

| Fixture | Minimum | Ordinary | Boundary first | Reserve ordinary |
| --- | ---: | ---: | ---: | ---: |
| Positive threshold | 50 | 158 | 174 | 175 |
| Negative threshold | -50 | 151 | 177 | 176 |
| Disjoint filter | 1 | 200 | 200 | 200 |
| Property excludes the filter boundary | 67 | 49 | 27 | 31 |
| Sparse pair | 13 | 180 | 180 | 180 |

The counts are runs that reached the true minimum out of 200 seeds per fixture and mode. Prioritization reduced property evaluations from 783 to 269 on the positive threshold and from 821 to 275 on the negative threshold. When the filter accepted `50` and the property failed only from `67`, trying the filter boundary first delayed the first improvement from 1.77 to 2.77 evaluations on average. Reserving ordinary attempts brought that to 2.21. On the sparse pair, all modes spent 495,332 filter calls preparing their observations and reached the same outcomes. These results support keeping the heuristic opt-in. The study exercises the production candidate sources in an instrumented single-input loop.

Boundary inference now tracks extrema as observations arrive. The shrinker can recognize a threshold from those extrema and scans rejections only when checking an enclosed range. In the long-history stress test of 12,000 accepted draws, the profiled median for 50 candidate constructions fell from 148.8 ms to 4.8 ms on Node 26. The setup times were 2.29 ms and 2.42 ms. The CPU profile attributed the old cost to repeatedly sorting the observations. The candidate histories and work counts matched before and after the change in all 3,000 short runs.

Run `npm run build` and `node --cpu-prof scripts/benchmark-shrink-prioritization.mjs` to reproduce the test. The script accepts another built `dist/` directory as its first argument and prints a digest of the candidate histories for each fixture and mode. [Benchmark](../../scripts/benchmark-shrink-prioritization.mjs)

In a separate runner comparison, deduplication reached the true minimum more often on an even-integer filter. It also made more filter calls to find distinct candidates. The comparison counts filter invocations and property evaluations separately. [Fully bound filtered shrinking](../performance/runner-profile.md#fully-bound-filtered-shrinking)
