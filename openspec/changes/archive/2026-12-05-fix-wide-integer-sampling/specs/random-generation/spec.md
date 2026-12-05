## MODIFIED Requirements

### Requirement: FluentRandomGenerator

The system SHALL provide a `FluentRandomGenerator` class for managing random number generation.

#### Scenario: Default generator
- **WHEN** a new FluentRandomGenerator is created without arguments
- **THEN** it uses a deterministic seeded generator with a 128-bit state and 32-bit outputs
- **AND** a random seed is generated using `Math.random`

#### Scenario: Custom generator
- **WHEN** a custom generator builder is provided
- **THEN** that builder is used to create the random generator
