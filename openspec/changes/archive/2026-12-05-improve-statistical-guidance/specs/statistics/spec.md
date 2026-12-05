## ADDED Requirements

### Requirement: First-Failure Guidance

The planner and independent first-failure runner SHALL use the same minimum number of valid passes for a threshold and confidence level.

#### Scenario: Confidence budget falls short
- **WHEN** an independent run stops with no counterexample before its confidence target
- **THEN** the report SHALL identify the threshold, stop reason, and remaining valid passes

### Requirement: Coverage Evidence by Evaluation Stage

The coverage result SHALL identify the counts and denominators for generated tuples, eligible tuples, and tuples that reach an assertion. Inference about generated frequency SHALL use generated tuples.

#### Scenario: A category never completes a property evaluation
- **WHEN** every generated case for a category is discarded by preconditions
- **THEN** the report SHALL distinguish generated coverage from the category's zero eligible cases

### Requirement: Coverage Monitoring at Planned Looks

Coverage checking SHALL support opt-in monitoring at a fixed schedule using an error allowance for all planned looks.

#### Scenario: A coverage requirement is decided before the draw cap
- **WHEN** the interval at a planned look establishes that a target is missed or all targets are met
- **THEN** a monitored check MAY stop and SHALL report the look, draw cap, and adjusted confidence
- **AND** the intervals SHALL preserve their declared coverage across the planned looks

## MODIFIED Requirements

### Requirement: Fixed-Budget Coverage Inference

By default, the system SHALL verify each declared coverage target using a completed fixed-budget sample of independent universal tuples. A caller MAY opt in to coverage monitoring at planned looks.

#### Scenario: Decide coverage from the interval
- **WHEN** the exact binomial interval lies wholly at or above the target
- **THEN** the result SHALL be `met`
- **WHEN** the interval lies wholly below the target
- **THEN** the result SHALL be `missed`
- **OTHERWISE** the result SHALL be `inconclusive`

#### Scenario: No complete sample
- **WHEN** the default fixed-budget check lacks a complete independent sample for a positive requirement
- **THEN** the result SHALL be inconclusive

#### Scenario: Coverage indicators
- **WHEN** a scenario declares labels and multiple coverage targets
- **THEN** the runner SHALL count each coverage target independently of labels and other target declarations
- **AND** discarded tuples SHALL remain in the generated coverage denominator
