# Change: Add typed quantified evidence and replay

> **Related GitHub issues** [#431](https://github.com/fluent-check/fluent-check/issues/431) and [#457](https://github.com/fluent-check/fluent-check/issues/457)

## Why

Callbacks infer named quantified and derived values. The result's example type claims the same full record even when a check returned a partial proof or no example. Reproducing the deciding branch currently requires rebuilding its quantifiers by hand.

## What changes

- Expose outcome-specific evidence with only quantified inputs. Include the binding or search resource when exact exploration exhausts its budget or cannot enumerate a domain.
- Replay a concrete assignment or the leading bindings of an exact decision. Replay rechecks the resulting branch under the original quantifier order and an explicit or inherited evaluation budget.
- Preserve named and positional input inference, support narrowing generator filters through type guards, and allow function values as explicit fixtures.
- Limit classification and coverage callbacks to the quantified inputs available before setup.

## Scope

The existing result, seed, and assertion APIs remain compatible. Replay checks the branch formed by binding the provided values. Exact replay continues to require enumerable remaining domains. The package release remains a separate milestone.
