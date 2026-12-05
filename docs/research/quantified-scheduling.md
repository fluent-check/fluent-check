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

## Reproduction

```sh
npm run build
node --cpu-prof scripts/benchmark-quantified-scheduling.mjs
```

To include the seeded comparison, install `fast-check@4.11.0` in a separate directory and pass that directory as the script's first argument. Pass an alternate FluentCheck `dist/index.js` path as the second argument to compare revisions. [Benchmark script](../../scripts/benchmark-quantified-scheduling.mjs)
