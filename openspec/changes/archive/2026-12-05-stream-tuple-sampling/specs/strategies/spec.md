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
- **THEN** the checker SHALL use tuple sampling for scenarios with one or more universal bindings
- **AND** scenarios with existential quantifiers SHALL use nested exploration
- **AND** scenarios with zero bindings SHALL use the existing evaluator and sampler

### Requirement: Sampler Interface

The system SHALL provide a `Sampler` interface for generating samples from arbitraries.

#### Scenario: Sample method
- **WHEN** `sampler.sample(arbitrary, count)` is called
- **THEN** it SHALL return an array of `FluentPick` values
- **AND** the array length SHALL be at most `count`

#### Scenario: Sample with bias method
- **WHEN** `sampler.sampleWithBias(arbitrary, count)` is called
- **THEN** it SHALL include corner cases from the arbitrary
- **AND** remaining samples SHALL be randomly generated

#### Scenario: Sample unique method
- **WHEN** `sampler.sampleUnique(arbitrary, count)` is called
- **THEN** it SHALL return only unique values
- **AND** uniqueness SHALL be determined by the arbitrary's equals function

#### Scenario: Sampler with statistics
- **WHEN** detailed statistics are enabled and the sampler generates a value
- **THEN** the sampler MAY record distribution data
- **AND** this data SHALL be aggregated with explorer statistics

#### Scenario: Sampler statistics delegation
- **WHEN** sampler decorators are composed (Biased → Cached → Deduping)
- **THEN** statistics collection SHALL occur at the appropriate layer
- **AND** deduplication SHALL be counted before filtering
- **AND** cache hits vs. generations SHALL be distinguishable (in Debug mode)

#### Scenario: Optional streaming sampler
- **WHEN** a sampler provides `sampleStream()`
- **THEN** the universal explorer MAY pull inputs from it on demand
- **AND** custom samplers without a stream SHALL keep their batch behavior

### Requirement: Tuple Sampling Explorer

The system SHALL provide an explorer that draws fresh complete tuples for scenarios with one or more universal bindings.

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

#### Scenario: Stop drawing at a decision
- **WHEN** a universal check reaches a counterexample or its evaluation limit
- **THEN** built-in streaming samplers SHALL produce no further test inputs
