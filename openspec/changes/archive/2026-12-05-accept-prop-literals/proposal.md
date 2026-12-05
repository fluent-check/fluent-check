# Change: Accept literal inputs in positional properties

## Why

Wrapping a fixed input in `constant()` adds ceremony to a shorthand property. The generator and the fixed value can share one positional call signature.

## What changes

- Accept primitive values alongside arbitraries in `prop()`.
- Normalize each primitive to a singleton arbitrary and use the same check, shrink, and replay paths.
- Preserve literal types in the predicate and in typed evidence. Structured fixtures use `constant()`.

## Impact

Existing arbitrary-only calls keep their inferred argument types. Property authors can combine generated inputs with fixed ones.
