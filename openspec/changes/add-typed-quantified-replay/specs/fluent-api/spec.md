## ADDED Requirements

### Requirement: Replay Quantified Evidence

The fluent scenario SHALL support replaying saved evidence by evaluating a new check with its bindings fixed.

#### Scenario: Replay an exact decision
- **WHEN** the replay receives leading bindings from an exact decision
- **THEN** it SHALL retain the quantifiers in declaration order and exactly evaluate the remaining domains
- **AND** the returned decision SHALL describe the restricted scenario

#### Scenario: Replay a concrete counterexample
- **WHEN** the replay receives a complete quantified assignment
- **THEN** it SHALL use those inputs and recompute any derived values

#### Scenario: Replay budget
- **WHEN** the replay cannot decide the branch within its evaluation limit
- **THEN** it SHALL return an exhausted result

#### Scenario: Reject malformed bindings
- **WHEN** replay receives a missing assignment field, a binding outside the declared prefix, or an unknown binding
- **THEN** the system SHALL reject the input before invoking the property

### Requirement: Preserved Property Input Types

The fluent API SHALL propagate generated input types into property callbacks and typed check evidence.

#### Scenario: Positional counterexample
- **WHEN** a shorthand property is built from a tuple of arbitraries
- **THEN** its counterexample evidence SHALL have a numbered field for each positional input of the corresponding type

#### Scenario: Function-valued given
- **WHEN** the user supplies a function through `givenValue`
- **THEN** property callbacks SHALL receive that function as a value

#### Scenario: Scope of classification and coverage
- **WHEN** a scenario declares derived values alongside classification or coverage callbacks
- **THEN** those callbacks SHALL infer only the quantified inputs available before setup
