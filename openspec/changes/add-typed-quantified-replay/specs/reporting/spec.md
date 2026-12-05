## ADDED Requirements

### Requirement: Typed Quantified Evidence

The system SHALL expose check evidence as a discriminated result keyed by the actual outcome.

#### Scenario: Inspect a concrete counterexample
- **WHEN** a check finds a concrete counterexample
- **THEN** the evidence SHALL expose the quantified assignment with its inferred input types
- **AND** values computed by given clauses SHALL NOT be required in the assignment

#### Scenario: Inspect exact proof bindings
- **WHEN** an exact check proves or refutes a mixed formula
- **THEN** its evidence SHALL expose any decisive leading bindings as a partial input record

#### Scenario: Inspect exhaustion
- **WHEN** an exact search cannot enumerate a binding or reaches a search limit
- **THEN** the exhausted evidence SHALL identify the binding or the search resource and limit
