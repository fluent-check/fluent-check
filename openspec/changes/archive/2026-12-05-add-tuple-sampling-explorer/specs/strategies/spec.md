## ADDED Requirements

### Requirement: Tuple Sampling Explorer

The system SHALL provide an explorer that draws fresh complete tuples for scenarios with multiple universal bindings.

#### Scenario: Multiple universal bindings
- **WHEN** a scenario has multiple `forall` bindings and no `exists` bindings
- **THEN** each generated random tuple SHALL draw a fresh value from each binding's arbitrary
- **AND** the evaluation count SHALL stay within the configured limit
- **AND** the same generator state, strategy, and seed SHALL reproduce the sample sequence

#### Scenario: Apply sampling configuration
- **WHEN** tuple exploration uses biased or deduplicated sampling
- **THEN** bias SHALL prioritize a bounded number of corner tuples
- **AND** deduplication SHALL compare entire tuples

#### Scenario: Shrink a tuple counterexample
- **WHEN** a tuple falsifies a property
- **THEN** the scenario SHALL preserve each binding's original pick for shrinking
- **AND** the resulting counterexample SHALL still falsify the property

## MODIFIED Requirements

### Requirement: Explorer Configuration

The system SHALL allow configuring which Explorer implementation to use.

#### Scenario: Configure via factory
- **WHEN** `factory.withNestedExploration()` is called
- **THEN** the resulting checker SHALL use NestedLoopExplorer

#### Scenario: Explicit tuple exploration
- **WHEN** `factory.withTupleExploration()` is called
- **THEN** the resulting checker SHALL use TupleSamplingExplorer

#### Scenario: Default explorer
- **WHEN** no explorer is explicitly configured
- **THEN** the checker SHALL use tuple sampling for scenarios with multiple universal bindings
- **AND** scenarios with existential quantifiers SHALL use nested exploration
- **AND** scenarios with zero or one binding SHALL use the existing evaluator and sampler
