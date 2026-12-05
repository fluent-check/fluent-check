# Exact search for a bounded job scheduler

Three unit-length jobs share one worker and three time slots. Each job has a release time and an inclusive deadline. A valid schedule assigns a distinct slot to each job inside its window. The check asks whether, for every feasible set of job windows, there is a valid schedule and the tested dispatch policy completes all three jobs. The two policies choose either the earliest deadline or the first available job in input order.

The oracle applies Hall's condition to the bipartite graph between jobs and slots. Each subset of jobs must have at least as many available slots as jobs. It agrees with explicit assignment enumeration on all 216 ordered workloads. Of those, 142 are feasible, and the input-order policy fails on 46. Preparing the fixture took 1.3 ms on the Node 26 runner and included 3,796 candidate checks of the full schedule product, separate from the benchmarked search.

## Equal-budget results

The table uses a budget of 108 predicate evaluations per run. Each exact run is compared with a plain nested loop over the same domains in the same order. The baseline agrees on the outcome, evaluation count, and any refuting input. fast-check 4.11.0 samples workloads and searches each inner domain manually. It uses the same evaluation cap and reports the number of refutations over 100 fixed seeds.

| Schedule domain | Workload order | FluentCheck and plain loop | fast-check refutations |
| --- | --- | --- | ---: |
| All 27 slot tuples | Forward | Refuted in 45 evaluations | 82 |
| All 27 slot tuples | Rotated | Refuted in 27 evaluations | 95 |
| All 27 slot tuples | Reverse | Budget exhausted | 76 |
| Six distinct-slot permutations | Forward | Refuted in 9 evaluations | 100 |
| Six distinct-slot permutations | Rotated | Refuted in 6 evaluations | 100 |
| Six distinct-slot permutations | Reverse | Refuted in 62 evaluations | 100 |

The reverse-order tuple search refutes the policy in 239 evaluations when given the full budget. For the forward order, the failing job windows are `[0,0]`, `[0,2]`, and `[0,1]`. FluentCheck returns those windows and replays the exact refutation. A separate existential check finds `[0,2,1]` as a feasible assignment in eight evaluations over the full product or two over permutations. The fast-check replay recovers the workload index and resolves it against the same domain. Shrinking was disabled for the comparison. FluentCheck's mixed exact refutation is a proof over all schedules for that workload.

## Complete proofs and cost

With a full budget, the exact runner proves that the deadline policy succeeds on all 142 feasible workloads. It takes 1,798 evaluations per proof over the full tuple domain and 439 over the permutation domain. The two domains agree because workloads require three distinct slots. The proof can exhaust the smaller domain without examining schedules that assign one slot twice.

On Node 26, across seven profiled batches of 100 complete proofs, converting the schedule domain from a tuple product to six explicit permutations reduced FluentCheck's median batch time from 75.9 ms to 17.6 ms. The equivalent reference loop took 2.2 ms and 1.1 ms per batch. The same tuple domain took 77.5 ms at `3dcd050` in a nearby profile run. Repeated runs varied by several milliseconds, so the fixture supports a clear gain from modeling the domain more tightly. The CPU profile places most of FluentCheck's overhead in statistics scoping, traversal, and converting bound picks to predicate inputs.

The benefit here is a declarative quantified check that applies one budget across both bindings and returns the input that refutes the formula. For early bug discovery under a tight budget, random workload selection remains competitive and can avoid an unfavorable enumeration order.

## Dependent schedule domains

A separate prototype generates schedules from the current jobs. It visits slots inside each job's window and rejects slots that are already occupied. Each branch gets its own lazy iterator. The prototype checks every generated schedule list against filtering the independent permutation list for all 216 workloads. It also compares 2,048 Boolean formulas over three quantifiers with direct truth-table reduction. Some of those formulas have an empty domain for one prefix and a nonempty domain for another.

On all three workload orders, the prototype agrees with FluentCheck's fixed-permutation search on both verdicts and the refuting jobs. For the input-order policy, predicate evaluations fall from 9 to 4, 6 to 1, and 62 to 11. Fixing the refuting jobs and rerunning the dependent domain reproduces each refutation. The prototype charges domain openings, yielded bindings, and each attempted slot, including slots rejected before a schedule can be yielded.

| Complete deadline proof | Fixed permutations | Dependent schedules |
| --- | ---: | ---: |
| Three jobs, 142 feasible workloads | 439 evaluations, 724 domain work units | 142 evaluations, 1,145 domain work units |
| Eight jobs, reverse singleton windows | 40,320 evaluations, 40,323 domain work units | 1 evaluation, 12 domain work units |

With caps of 150 predicate evaluations and 2,000 domain work units, the dependent search completes the three-job proof and the fixed search exhausts its predicate budget. With caps of 1,500 evaluations and 900 domain work units, the fixed search completes and the dependent search exhausts its domain budget. With caps of 108 on both resources, the dependent search proves the eight-job case and the fixed search runs out of domain work. This eight-job fixture has one legal schedule, deliberately placed last in the fixed permutation order.

Both variants use the same prototype evaluator during timing. Fixed permutations are precomputed and reused outside the timed batches. On Node 26, seven batches of 100 three-job proofs had medians of 4.56 ms for fixed permutations and 4.81 ms for dependent schedules. On Node 24 the medians were 4.77 ms and 4.95 ms. Replacing recursive iterator delegation with one backtracking iterator brought the dependent median down from 21.00 ms and 22.00 ms respectively. The eight-job case benefits from the window constraints even when the fixed list is precomputed. Five proofs took 7.70 ms with fixed permutations and roughly 0.004 ms with dependent generation on Node 26.

### Lowering declared constraints

The prototype compiles each distinct window to a bit mask once. Enumeration intersects the window with the unused slots and visits the remaining bits in slot order. It emits the same ordered schedule lists for all 216 workloads. Building a mask anew for each job in each branch used 1,363 domain work units on the three-job proof. Sharing the six distinct masks reduced that to 937, compared with 1,145 for the original dependent iterator. The prepared table has six entries for three slots and 36 for eight.

When the test needs only schedule existence, the prototype factors the workload-level dispatch assertion out of the existential branch. If the assertion holds, it checks whether a bipartite matching assigns a slot to every job. The three-job proof still runs the policy once on each of the 142 workloads. It uses zero whole-schedule evaluations and 759 domain work units, and completes with a 900-unit cap. On both Node versions, the three-job timing medians for all four strategies fell between 4.4 ms and 5.0 ms per 100 proofs.

Matching alone gives a different answer on 58 of the 216 workloads when the assertion also requires job 0 to precede job 1. That relation can be declared and lowered explicitly. Split the slots at a boundary, restrict the first job to slots at or before it, restrict the second to slots after it, and solve each restricted matching. The prototype agrees with explicit enumeration for all 1,944 workload-and-job-pair combinations.

| Eight-job refutation | Bit-mask enumeration, domain work | Matching with declared constraints, domain work |
| --- | ---: | ---: |
| Three jobs compete for two late slots | 15,283 | 22 |
| Valid schedules exist, with the required job order reversed in every one | 455 | 6 |

With a shared cap of 108 units, both enumeration runs exhaust their budget and both lowered searches prove the refutation. Enumeration reaches zero and 26 whole-schedule evaluations respectively before exhaustion. On Node 26, median times for batches of 20 complete refutations fell from 4.74 ms to about 0.01 ms for the two-slot conflict and from 0.22 ms to about 0.008 ms for the precedence test. Node 24 shows the same pattern. Generation work counts domain openings, yielded bindings, slot attempts, matching edge probes, or precedence splits as appropriate. Mask and permutation preparation is outside the timed searches.

A public exact-search API should pass earlier quantified values to the domain and distinguish domain work from predicate evaluations. It can select a solver for declared relations and enumerate for arbitrary callbacks. Moving a workload assertion ahead of the inner search requires an explicit pure guard with existential conjunction semantics. A false guard inside a universal branch has a different meaning when the domain is empty. A solver must preserve witnesses when the result exposes them, and exhaustion must remain inconclusive. Replay must rebuild free domains from the saved prefix. Sampling, independent coverage, and shrinking need their own dependency rules. [Reproduction script](../../scripts/benchmark-dependent-finite.mjs)

### Compile precedence into time windows

The second prototype handles unit jobs on one worker with contiguous integer windows and up to 32 slots. It compiles the precedence graph to topological order. An edge from job `u` to job `v` raises `v`'s earliest start to at least `u`'s plus one and lowers `u`'s latest start to at most `v`'s minus one. A forward pass propagates releases and a reverse pass propagates deadlines. Cycles and contradictory bounds establish infeasibility. The prototype implements the consistent-window reduction for this integer-slot model. [Handbook on Scheduling, §4.1](https://ub1.uvs.edu/site/local/ebooks/ER%20001100.pdf#page=93)

The solver visits the tightened deadlines in increasing order and gives each job the earliest free slot at or after its release. In a feasible assignment, that slot is either free or occupied by a job with an equal or later deadline. Moving that job to the first job's original slot preserves its window, so each greedy choice preserves feasibility. Along a precedence edge, the predecessor is placed first and its release is earlier. Any earlier slot that a successor could take would have been available to the predecessor when it was placed. The returned assignment therefore satisfies the original windows and all the edges. The solver visits each edge twice and each job a constant number of times. Deadline buckets and free slots fit in word masks.

An injective-assignment oracle checked all 64 directed graphs over three jobs, with both three and four available slots, and eight graph shapes across all 10,000 four-job workloads. The solver agreed on 157,824 cases and every one of its 26,653 positive witnesses independently passed the window, distinctness, and precedence checks. The oracle covered cycles, duplicate edges, and unused slots. A separate boundary case exercised slot 31.

| 24-job workload | Prior solver work | Interval solver work with prepared graph | Interval solver work including preparation |
| --- | ---: | ---: | ---: |
| All windows open | 300 | 73 | 97 |
| Precedence feasible at the last split | 2,599 | 98 | 124 |
| Precedence infeasible | 2,321 | 95 | 121 |

Under a shared 128-unit cap the prior solver exhausted all three runs and the interval solver completed them, including graph preparation. A 23-edge reverse chain returned its full witness in 212 units including preparation. A cap one unit below the observed requirement returned exhaustion on every measured path. Work units count matching edge probes and split attempts for the prior solver, and graph preparation, bound propagation, bucket operations, and placements for the interval solver.

On Node 26 the last-split benchmark fell from 6.65 ms to 0.30 ms per 200 solves with prepared graphs, and Node 24 went from 6.79 ms to 0.34 ms. The small unlinked workload still favors the earlier matching implementation. Across 100 sweeps of 142 feasible three-job inputs, it took 1.91 ms on Node 26 versus 2.29 ms for the interval solver. The new path can return a concrete witness and handles precedence graphs. General matching still applies to domains with holes, and arbitrary predicates still use enumeration. [Second-pass benchmark](../../scripts/benchmark-interval-scheduling.mjs)

## Reproduction

The [symmetry study](search-symmetry.md#interchangeable-jobs-and-quantified-inputs) checks schedule feasibility on canonical job groups and measures which dispatch failures sorting the jobs would hide.

```sh
npm run build
node --cpu-prof scripts/benchmark-quantified-scheduling.mjs
```

To include the seeded comparison, install `fast-check@4.11.0` in a separate directory and pass that directory as the script's first argument. Pass an alternate FluentCheck `dist/index.js` path as the second argument to compare revisions. [Benchmark script](../../scripts/benchmark-quantified-scheduling.mjs)

Run `node --cpu-prof scripts/benchmark-dependent-finite.mjs` after the build to repeat the dependent-domain measurements.

Run `node --cpu-prof scripts/benchmark-interval-scheduling.mjs` to check the precedence solver against exhaustive assignments and repeat the prepared and cold work comparisons.
