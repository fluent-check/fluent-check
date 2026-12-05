## ADDED Requirements

### Requirement: Statistical Evidence in Reports

The human-readable and structured formats SHALL expose the statistical evidence carried in a result with its applicable sampling scope.

#### Scenario: Coverage miss and property failure in the same check
- **WHEN** a coverage check conclusively misses a target and finds a property counterexample
- **THEN** the coverage error SHALL expose both the coverage report and the counterexample
- **AND** callers SHALL be able to request the structured result without throwing on the coverage verdict
