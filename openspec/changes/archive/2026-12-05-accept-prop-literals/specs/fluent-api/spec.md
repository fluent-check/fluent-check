## ADDED Requirements

### Requirement: Fixed Inputs in Property Shorthand

The shorthand property builder SHALL accept primitive values and arbitraries in the same positional call.

#### Scenario: Evaluate a mixed input property
- **WHEN** a check uses a primitive value alongside an arbitrary
- **THEN** that position SHALL behave as a singleton arbitrary and appear in counterexamples and replay

#### Scenario: Infer a fixed input's type
- **WHEN** the caller supplies a literal as a positional input
- **THEN** the predicate and typed evidence SHALL infer the literal's type

#### Scenario: Supply a structured fixture
- **WHEN** the user passes a record, array, or function as a fixed value through `constant()`
- **THEN** the property SHALL receive the supplied fixture at that position
