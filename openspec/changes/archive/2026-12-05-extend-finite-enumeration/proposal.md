# Change: Enumerate structured finite domains

> **Related GitHub issue:** [#457](https://github.com/fluent-check/fluent-check/issues/457)

## Why

Finite-domain checks support scalar bindings. Allocator and scheduler inputs often bundle finite choices into a tuple or record. The checker also inherits integer enumeration for real-valued arbitraries with integral endpoints, which can turn an incomplete check into a false proof.

## What Changes

- Reject exact enumeration of non-constant real ranges.
- Enumerate tuples, records, and unions when their components explicitly enumerate their domains.
- Produce composites lazily and stop at an empty domain, including when it occurs deep in a quantified check.
- Validate exact outcomes and work counts against the equivalent flat domains.
