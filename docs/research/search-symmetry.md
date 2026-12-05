# Symmetry in finite property tests

Symmetry reduces an exact search when every omitted assignment has a representative with the same verdict. The reduction must preserve the domain and the property being checked, including the behavior of the implementation. Generating the representatives directly saves search work. Canonicalizing each raw input and deduplicating it can save predicate calls while still traversing the full domain. [Crawford et al., *Symmetry-Breaking Predicates for Search Problems*, §3](https://www.cs.uoregon.edu/Reports/TR-1996-012.pdf#page=5)

## Search trees and key ranks

The reference and the two classifiers in the search-tree example depend on the tree's shape and on comparisons between keys. Within a fixed shape, two assignments are equivalent when they agree on every key ordering and equality. Map the distinct keys in increasing order to consecutive ranks and preserve ties. For example, `[-4, 8, -4, 12]` has the rank pattern `[0, 1, 0, 2]`. The representative uses the first three values of the input alphabet. Every assignment with this pattern comes from choosing three ordered values and substituting them at the same positions. [Tree example](fast-check-ports.md#recursive-search-trees)

The experiment keeps the same five full tree shapes of at most three levels. With `m` keys, the raw domain has `m + m³ + 2m⁵ + m⁷` members. For each shape with `n` nodes and each `k ≤ min(n, m)`, the generator visits assignments that use every rank from `0` through `k − 1`. It abandons a prefix as soon as there are fewer unassigned nodes than unused ranks. The generator tests the representatives with FluentCheck and counts the raw inputs they cover by summing `binomial(m, k)` across them.

| Available keys | Full domain | Rank representatives | Locally ordered representatives | Ancestor defect classes |
| ---: | ---: | ---: | ---: | ---: |
| 3 | 2,703 | 2,309 | 15 | 10 |
| 7 | 857,507 | 48,389 | 189 | 170 |
| 15 | 172,381,515 | 48,389 | 189 | 170 |

The three-key fixture saves 14.6% of the full evaluations. The 15-key run reduces the number of predicate evaluations by about 3,562×. The representative count stops growing once there are enough distinct keys for every node in the largest shape. The script exhausts the 2,703-tree fixture to check that normalization preserves both classifier verdicts and agreement with the oracle. For the wider domains it enumerates the representatives and reconstructs the raw counts from their class sizes. The table measures predicate evaluations and domain sizes.

Enumeration order still affects how quickly a search stops at a defect. In the three-key fixture, the rank generator found and replayed the ancestor defect at evaluation 48. The original full enumeration found it at evaluation 18, and the locally ordered domain found it at evaluation 3. The reduction pays off most directly for complete proofs of wider domains.

Uniform sampling of representatives changes the input distribution. A rank pattern using `k` distinct keys represents `binomial(m, k)` raw assignments. Sampling classes proportional to that weight and then uniformly choosing a `k`-element subset of the key alphabet recovers uniform raw sampling. In the three-key fixture, ten failing classes account for the twelve failing labelled trees. The locally ordered sampler from the port uses a different distribution to find the ancestor bug sooner.

## Where the assumptions fail

- **Key-dependent implementation.** A mutant that rejects a one-node tree with the maximum key fails once in the raw three-key domain. It passes every rank representative because the only one-node representative uses the minimum key. Rank reduction provides a proof over the full domain only when the actual implementation is invariant under the relabeling.
- **Left/right mirror.** Reflecting a tree and negating its keys preserves the ordering rules when all keys are distinct. It reduces the nine distinct-key trees in the small fixture to six representatives. The duplicate convention breaks this symmetry on the full domain. A root `0` with children `0` and `1` is valid. Its mirror with children `−1` and `0` puts an equal key on the strict right side.

For a black-box classifier, a useful companion property checks `classify(tree) === classify(relabel(tree))` across increasing relabelings. Include original inputs with ties, boundary keys, and unusual gaps to exercise the implementation's own invariance. A passing sample establishes evidence about the sampled transformations. An exact proof over representatives needs invariance established over the whole domain, for example by construction of an order-only predicate.

## Interchangeable jobs and quantified inputs

Sorting the three jobs' windows gives a representative for each multiset. Pure schedule feasibility is invariant because a witness on the sorted workload can be mapped back through the inverse permutation. For a fixed workload, jobs with equal windows can also exchange their assigned slots. Requiring increasing slots within each equal-window group picks one assignment from each such class. The script checks both reductions against explicit permutations and verifies the transported witness for every feasible original workload. [Scheduling fixture](quantified-scheduling.md)

| Three-job search domain | Original cases | Representatives |
| --- | ---: | ---: |
| Ordered workloads | 216 | 56 |
| Feasible workloads | 142 | 30 |
| Valid assignments across all ordered workloads, sorting slots within equal-window groups | 216 | 172 |

The input-order dispatch policy uses a job's position as part of the decision. Its 46 failures span 16 workload classes. Testing only the release-then-deadline sorted workload exposes failures in three of those classes and misses the other thirteen. Job names, precedence edges, and tie-breaking rules all have to move with a symmetry or be preserved by it. Equal windows alone establish interchangeability only for the feasibility predicate used here.

Mixed quantifiers also depend on where a reduction is applied. In `∀x ∈ {0, 1}. ∃y ∈ {0, 1}. x ≠ y`, simultaneously swapping `0` and `1` preserves the relation. Keeping just `x = 0` and searching both `y` values preserves the proof. Independently keeping just `0` for each variable changes the result to false. A reduction of the inner domain must use symmetries that fix the already-bound prefix, or transport the prefix and its dependent domains together.

## Applying this in FluentCheck

1. Start with an explicit enumerable domain for the representative assignments. For declared interchangeable values, generate in first-occurrence order. For interchangeable jobs, sort only inside a group that shares every relevant constraint. This avoids generating assignments that an after-the-fact symmetry predicate would discard.
2. Keep the original domain available for metamorphic checks and concrete replay. When a dependent domain is reduced, record the reindexing or a concrete transported witness so that it can be verified against the original bindings. Keep a distinct report for exact coverage of representatives and maintain class weights separately when sampling claims refer to the original distribution.
3. Apply reductions to declared structural constraints and independently verified invariants. Arbitrary callbacks can observe labels, input order, and setup state. Static inference from a generator's TypeScript type cannot establish invariance of those callbacks. Benchmark generation work as well as predicate calls before adopting a rule in the exact runner.

## Reproduce

```sh
npm ci
node --import tsx scripts/analyze-search-symmetry.mjs
```

The script reports complete rank-domain checks, unsupported symmetry controls, transported schedule witnesses, and the mixed-quantifier control on Node 24 and 26. [Analysis script](../../scripts/analyze-search-symmetry.mjs)
