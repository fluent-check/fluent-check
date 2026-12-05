## MODIFIED Requirements

### Requirement: Confidence-Based Termination

The system SHALL support stopping independent universal checks at a target confidence level.

#### Scenario: Terminate at target confidence
- **WHEN** a scheduled confidence check reaches the configured target
- **THEN** exploration SHALL stop with a sampled pass

#### Scenario: Higher confidence requires more tests
- **WHEN** the requested confidence increases at a fixed pass-rate threshold
- **THEN** the number of consecutive passes required SHALL increase or stay equal after rounding

#### Scenario: Continue until minimum confidence
- **WHEN** `.withMinConfidence(level)` is configured and the initial budget ends below that level
- **THEN** the runner SHALL continue drawing up to the configured maximum iteration count

#### Scenario: Safety upper bound
- **WHEN** `.withMaxIterations(n)` is configured
- **THEN** exploration SHALL perform at most `n` evaluations

#### Scenario: Target remains unmet
- **WHEN** the cap is reached and the confidence target is unmet
- **THEN** the result SHALL be exhausted

### Requirement: Pass-Rate Threshold Configuration

The system SHALL allow callers to configure the pass-rate threshold of the one-sided test.

#### Scenario: Default pass-rate threshold
- **WHEN** confidence mode is enabled without a configured threshold
- **THEN** the runner SHALL test the threshold `0.999`

#### Scenario: Configure pass-rate threshold
- **WHEN** `.withPassRateThreshold(q)` is configured
- **THEN** the runner SHALL use `q` for its confidence calculation and stopping rule

#### Scenario: Stricter threshold lowers confidence
- **WHEN** the pass-rate threshold increases while the observed successes stay fixed
- **THEN** confidence SHALL decrease

### Requirement: Confidence Terminal Method

The system SHALL provide a convenience method for confidence-based checking.

#### Scenario: Check with confidence
- **WHEN** `.checkWithConfidence(level)` is called on a universal scenario with default exploration
- **THEN** the check SHALL use independent draws and honor the caller's budgets, RNG, and shrinking configuration
- **AND** exploration SHALL end at a scheduled crossing, a counterexample, or the configured limit

#### Scenario: Preserve factory configuration
- **WHEN** a configured strategy is used for `.checkWithConfidence(level)`
- **THEN** its shrinking, explicit explorer, and random generator settings SHALL still apply
- **AND** independent draws SHALL use sampling with replacement
