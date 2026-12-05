## MODIFIED Requirements

### Requirement: Seed Management

The system SHALL support seed-based reproducibility.

#### Scenario: Provide seed
- **WHEN** a seed is provided to FluentRandomGenerator
- **THEN** the generator produces deterministic sequences

#### Scenario: Retrieve seed
- **WHEN** a test completes
- **THEN** the seed used is available in the result for reproduction

#### Scenario: Replay filtered draws
- **WHEN** a normal check is rerun with the same strategy, stable generators and callbacks, and the same seed
- **THEN** earlier checks SHALL NOT change its initial filter estimates or experimental boundary observations
- **AND** a nested check SHALL preserve the outer check's current state

#### Scenario: Override the seed for one check
- **WHEN** `check({seed})` overrides a strategy's configured seed
- **THEN** that check SHALL use the supplied seed
- **AND** later checks SHALL retain the strategy's configured seed
