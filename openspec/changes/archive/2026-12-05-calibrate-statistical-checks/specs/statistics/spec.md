## MODIFIED Requirements

### Requirement: Confidence Calculation

The runner SHALL calculate a one-sided test of the configured pass-rate threshold using independent universal draws with replacement.

#### Scenario: Calculate confidence after successful tests
- **WHEN** the first `k` valid draws pass and the threshold is `q`
- **THEN** `statistics.confidence` SHALL report `1 - q^k`

#### Scenario: Calculate confidence after mixed results
- **WHEN** a confidence check finds a counterexample
- **THEN** it SHALL report confidence zero and stop exploration

#### Scenario: Confidence increases with more tests
- **WHEN** independent valid draws continue to pass
- **THEN** the reported confidence SHALL increase toward one

#### Scenario: Confidence uses configured pass-rate threshold
- **WHEN** the pass-rate threshold increases for the same positive number of observed successes
- **THEN** the reported confidence SHALL decrease

#### Scenario: Other exploration strategies
- **WHEN** exploration uses a different sampling contract
- **THEN** the runner SHALL provide descriptive statistics without independent-sample inference

### Requirement: Credible Interval

The independent confidence runner SHALL provide a separate descriptive Bayesian credible interval.

#### Scenario: Compute credible interval
- **WHEN** independent confidence sampling has valid test results
- **THEN** `statistics.credibleInterval` SHALL contain the 95% Beta posterior interval
- **AND** the credible interval SHALL NOT determine stopping

#### Scenario: Narrow interval with many tests
- **WHEN** 10000 independent tests pass without a failure
- **THEN** the credible interval SHALL concentrate near one

## ADDED Requirements

### Requirement: Fixed-Budget Coverage Inference

The system SHALL verify each declared coverage target using a completed fixed-budget sample of independent universal tuples.

#### Scenario: Decide coverage from the interval
- **WHEN** the exact binomial interval lies wholly at or above the target
- **THEN** the result SHALL be `met`
- **WHEN** the interval lies wholly below the target
- **THEN** the result SHALL be `missed`
- **OTHERWISE** the result SHALL be `inconclusive`

#### Scenario: No complete sample
- **WHEN** a positive requirement lacks a complete fixed-budget sample
- **THEN** the result SHALL be inconclusive

#### Scenario: Coverage indicators
- **WHEN** a scenario declares labels and multiple coverage targets
- **THEN** the runner SHALL count each coverage target independently of labels and other target declarations
- **AND** discarded tuples SHALL remain in the coverage denominator
