## ADDED Requirements

### Requirement: Narrowing Filter Inference

The system SHALL propagate narrowed generated value types from filter type guards.

#### Scenario: Narrow a generated union
- **WHEN** `filter` or `suchThat` accepts a type predicate
- **THEN** the result SHALL infer the accepted subtype and preserve its estimated-size API
