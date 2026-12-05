# Porting three fast-check examples to FluentCheck

These headless ports use the same subjects and reference checks on both sides. They preserve the recursive tree, state transitions, and completion-order properties of the upstream examples while using small data domains. The comparison uses fast-check 4.11.0 and runs on Node 24 and 26.

| Upstream example | fast-check port | FluentCheck port |
| --- | --- | --- |
| Binary search tree | Generate full trees with `letrec` and shrink through the recursive alternatives. | Sample both the full domain and a locally ordered family. Enumerate either domain exactly and try pruning before key changes. |
| Music player | Use `commands` and `modelRun`. The command adapter supplies applicability and checks each transition against the model. | Generate a named sequence of actions, build fresh model and player state in `given`, and apply the guards explicitly. |
| Autocomplete | Resolve real promises via `scheduler()` and check the visible suggestions after every completion. | Generate explicit response orders over the same controller state. Enumerate all six orders in exact mode. |

## Recursive search trees

The upstream example checks whether a binary search tree satisfies its ordering rules. The port uses full trees of at most three levels, keys from −1 to 1, and the upstream convention that equal keys can go to the left. The reference checks every descendant against its ancestor. The subject implements the rule with inherited bounds. The injected defect checks immediate child edges and forgets an ancestor's bound. [Upstream search-tree example](https://github.com/dubzzz/fast-check/blob/be3697936174bd080e262a25883635c395a04171/examples/002-recursive/isSearchTree/main.spec.ts) · [FluentCheck port](../../examples/fast-check/search-tree.ts)

The full domain enumerates 2,703 trees. All 12 failures occur among the 21 trees that satisfy every immediate parent-child comparison. The targeted generator constructs those 21 trees by restricting each child's key using its parent and then resetting the bounds for the next edge. Exact search finds the first failure at evaluation 3 in this family and evaluation 18 in the full domain. The correct classifier passes both proofs. The full corpus gives the same verdicts and first failure as explicit fast-check examples. The default FluentCheck example allocates a quarter of its random draws to the locally ordered family and still enumerates the full domain in exact mode.

The shrinker tries replacing a subtree with a leaf that keeps its root key before trying key changes. From the same seven-node tree found by the original broad sampler at seed 9, the revised port returns a five-node counterexample after eight shrink predicate calls. It reaches five nodes from each of the 12 known failing trees, using 105 shrink calls in total. Five nodes are the minimum because a smaller full tree has no grandchild. Both libraries also returned five-node counterexamples from their separately generated first failing seeds.

On broad-sampling seed 9, the runner before this change made 10,001 predicate calls during shrinking. Running the original candidate generator with the corrected runner made 101 calls and still returned seven nodes. The runner now verifies each fully fixed candidate once. The example's ordered tree candidates account for the remaining reduction from 101 to eight and produce the smaller counterexample. The comparison harness counts calls after initial discovery and before replay.

The [symmetry study](search-symmetry.md#search-trees-and-key-ranks) measures exact search over key-rank representatives and shows which classifier defects that reduction can hide.

The coverage-guided variant first measures locally ordered trees under broad generation. If the target is missed or inconclusive, it reserves part of the discovery budget for that family. The pilot measured three matches in 1,024 broad draws and reserved eight of 32 discovery draws for focused search. It uses the saved tree binding to replay a failure from either phase. [Guidance example](../../examples/fast-check/search-tree-guidance.ts) · [Matched-budget comparison](../performance/statistical-guidance.md#coverage-guided-tree-search)

## Stateful music player

The original player tests use commands such as play, pause, next, and insert. The important insertion invariant is that adding a track preserves the identity of the currently selected track. The port's model remembers that identity and the implementation keeps a numeric index. The injected defect leaves the index unchanged even when an insertion shifts the track. Both versions skip attempts to insert a duplicate and compare model and implementation after each applied command. [Upstream player example](https://github.com/dubzzz/fast-check/blob/be3697936174bd080e262a25883635c395a04171/examples/004-stateMachine/musicPlayer/main.spec.ts) · [FluentCheck port](../../examples/fast-check/music-player.ts)

The comparison runs 1,600 short traces on both the correct and defective players. The applied commands and verdicts agree in all 3,200 checks. FluentCheck also proves the 1,600 traces directly by enumerating tuples of length zero through three. This bounded proof is separate from the sampled property, which generates arrays of up to 12 actions.

For the first failing seed, both shrinkers retained one insertion. FluentCheck reported position 4, which wraps to slot 0 on a one-track playlist. Fast-check shrank the position to 0. The fast-check command replay uses seed, path, and the command replay path. FluentCheck replays the saved initial playlist and action array, recomputing the model and player setup. The trace interpreter and its guards are part of the FluentCheck example. [Fast-check command replay](https://fast-check.dev/docs/advanced/model-based-testing/#replay-model-based-tests)

## Autocomplete completion orders

The port focuses on the upstream property that visible suggestions should grow or remain stable as requests resolve after the queries have been issued. It fixes three successive queries and a small vocabulary, and uses a headless controller in place of the React view. The defect accepts an older compatible response after a more specific response and can reduce the number of visible suggestions. [Upstream autocomplete example](https://github.com/dubzzz/fast-check/blob/be3697936174bd080e262a25883635c395a04171/examples/005-race/autocomplete/main.spec.tsx) · [FluentCheck port](../../examples/fast-check/autocomplete.ts)

Fast-check runs actual scheduled promises and FluentCheck feeds the same completion events synchronously. The prescribed scheduler and explicit traces agree for every order on both implementations. The good controller passes all six orders and the defect fails four. FluentCheck proves this finite event model and replays a fixed order. Fast-check's scheduler also works when timing emerges from asynchronous application code. The port's scope is the specified completion model after all three queries have been typed. [Fast-check scheduling](https://fast-check.dev/docs/advanced/race-conditions/)

## Sampled comparison

The runner uses seeds 1 through 64 and allows at most 32 property evaluations per seed. Detection runs stop at the first failure with shrinking disabled. The totals count predicate invocations on the defective subjects. The seed numbers identify trials, and each library draws from its own generators. The correct subjects passed every sampled run.

| Defect | FluentCheck detections | fast-check detections | FluentCheck evaluations | fast-check evaluations |
| --- | ---: | ---: | ---: | ---: |
| Search tree ancestor violation, broad samplers | 7/64 | 7/64 | 1,915 | 1,957 |
| Insertion changes the selected track | 64/64 | 64/64 | 192 | 249 |
| Older autocomplete response replaces newer suggestions | 64/64 | 64/64 | 98 | 92 |

The FluentCheck tree sampler with the locally ordered family detected **64/64** failures in **347** evaluations. That run measures the effect of changing the input distribution. The broad-sampler row shows the original comparison. The player illustrates the convenience of native command generation and replay metadata. The autocomplete comparison shows which timing bug survives a synchronous event model and where an asynchronous scheduler provides wider coverage.

In the FluentCheck ports, `given` infers the fresh player session and evidence preserves the generated playlist and actions. A strategy stored in a variable can be passed to `scenario().config(strategy)` before the named bindings. Once the chain has a specific context, TypeScript requires a strategy factory that is typed for that context. The exported example functions use a named return type for `check` and `replay` so TypeScript can emit their declarations. [Example return type](../../examples/fast-check/checkable-scenario.ts)

## Reproduce

Run the FluentCheck-only regression tests with the repository dependencies.

```sh
npm ci
npm test -- --grep 'Fast-check example ports'
```

Install the comparison dependency in a separate directory to run the paired probes. The script verifies the complete tree corpus, common player traces, controlled promise schedules, seeded detections, and both replay styles. [Comparison harness](../../scripts/compare-fast-check-examples.mjs)

```sh
comparison_dir=$(mktemp -d)
npm install --prefix "$comparison_dir" --no-save --ignore-scripts fast-check@4.11.0
node --import tsx scripts/compare-fast-check-examples.mjs "$comparison_dir"
```
