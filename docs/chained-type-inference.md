# Chained type inference

FluentCheck accumulates a named TypeScript record as you write a property. Each setup or assertion callback sees the names and types available at that point in the chain. A second record tracks the quantified inputs available for classification, reporting, and replay.

## What the editor knows

```typescript
const check = fc.scenario()
  .config(fc.strategy().withExhaustive())
  .forall('demand', fc.integer(0, 3))
  .givenValue('needs', (n: number) => n + 1)
  .given('required', ({demand, needs}) => needs(demand))
  .exists('capacity', fc.integer(0, 2))
  .then(({required, capacity}) => capacity >= required)
```

The callback that computes `required` sees `demand: number` and `needs: (n: number) => number`. The assertion can also use `required: number` and `capacity: number`. The result's evidence tracks `demand` and `capacity`. A replay recomputes `needs` and `required` from the scenario.

The builder retains literal argument names with `const` type parameters and extends the current callback record with a mapped `Record<K, V>`. It flattens that intersection for readable hovers. The generator determines `V` for quantifiers, and the return type of the factory determines `V` for a derived binding. The name constraint catches a second declaration of a known literal binding. `NoInfer` in generator transformations keeps a shrink helper from widening the type inferred from the mapping function. [Fluent builder](../src/FluentCheck.ts) · [Generator types](../src/arbitraries/types.ts) · [TypeScript const type parameters](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html#const-type-parameters) · [TypeScript NoInfer](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-4.html#the-noinfer-utility-type)

This is useful in longer tests where names are introduced in stages with different roles. Fast-check also infers positional properties from a tuple of arbitraries and named fields from `record`. FluentCheck carries names through separate universal, existential, and setup clauses, then exposes those input names in typed proof evidence. [fast-check property](https://fast-check.dev/docs/api/functions/property/) · [fast-check record](https://fast-check.dev/docs/api/functions/record/)

## Authoring properties

- `given(name, factory)` contextually types the factory parameter. A function with a parameter type incompatible with the current context is a compile error. Use `givenValue(name, value)` to bind a function for the property to call directly.
- Classification and coverage callbacks see only quantified inputs. These callbacks run before setup so their counts include discarded tests. Use a mapped arbitrary to attach a derived category to a generated value when you need that category in both the coverage and the assertion.
- `filter` and `suchThat` carry a type predicate into the generated value type. For example, `fc.oneof([null, 'ready']).filter(value => value !== null)` supplies `'ready'` to the next callback. An explicit predicate works too. The runtime still performs the filter. [Inferred type predicates](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-5.html#inferred-type-predicates)
- `prop` infers the predicate's positional arguments from the arbitrary tuple. Its evidence preserves the corresponding `arg0`, `arg1`, and later fields. `prop(...).check({seed})` and `prop(...).replay(evidence)` use the same check and replay machinery as named scenarios. [Positional properties](../src/FluentProperty.ts)

Errors such as a duplicate literal name, a factory requiring a key that has yet to be bound, a numeric operation on a string, or a replay with a missing concrete input are caught at compile time. Proof outcomes require runtime evaluation. The callback types describe the values in a test case. Finite-domain eligibility and the result of a quantified search are separate runtime checks. A narrowing filter still requires sampling unless its arbitrary supports exact enumeration.

## Inspecting and replaying typed evidence

```typescript
const failure = check.check().evidence
if (failure.kind === 'proven-fail') {
  console.log(failure.bindings.demand) // number | undefined
  check.replay(failure, {maxTests: 3}).assertNotSatisfiable()
}
```

Switch on `evidence.kind`. A `counterexample` contains the quantified assignment. An exact proof has a partial record of leading bindings. A sampled witness can also contain partial bindings. Exhaustion supplies a reason and, for exact search, the unsupported binding or exhausted resource when available. The legacy `example` property remains available for existing consumers. Use `evidence` when you need the type checker to distinguish these cases. [Result and replay contract](reporting.md#replaying-a-quantified-result)

## Compiler and editor verification

`npm run test:types` checks positive inference and expected diagnostics. `npm run test:package` verifies replay against an installed tarball and uses TypeScript's language service to check completions against the emitted declarations. The completion probe covers callback fields, a narrowed record field, classification, proof bindings, and positional evidence. A separate TypeScript 6.0.3 probe checked a chain of 48 quantified inputs and 48 derived bindings with inference at both ends of the chain.

Compared with `ea5e6e7`, TypeScript 6.0.3 instantiated 182,545 types across the type-test project, up from 142,712. The 48-input probe went from 134,740 to 170,172. Both measurements used `--extendedDiagnostics`. Use the long-chain probe and editor completions to evaluate further type features. [Compiler and editor tests](../test/types/quantified-replay.types.ts) · [Language-service probe](../scripts/check-type-inference.mjs)

## Further improvements

1. Model generators that depend on earlier inputs if a pilot needs them. A scheduler could compute a finite set of eligible assignments from each job set with an inferred factory parameter. The runtime would need to enumerate each branch's domain and account for building it within the search budget. [Roadmap](roadmap.md#4-extend-exact-search-where-the-pilot-needs-it)
2. Represent computed binding names more conservatively. A union such as `'left' | 'right'` can currently appear to bind both fields. The runtime selects one name. A union of possible records or optional fields would reflect that behavior. Check how each choice affects completion in helper functions that build chains dynamically.
3. Track the known leading quantifier block if consumers need more precise proof evidence. That would allow the editor to suggest only possible prefix names, with later bindings excluded. The current partial record handles empty proofs and mixed quantifier orders without adding an ordered type parameter to every step.
