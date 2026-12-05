## MODIFIED Requirements

### Requirement: Check Execution

The system SHALL provide a `check()` method that executes the property-based test and returns a result, while cleanly separating execution from reporting and logging concerns.

#### Scenario: Execute property test
- **WHEN** `.check()` is called
- **THEN** test cases SHALL be generated according to the configured strategy (Explorer, Shrinker, Sampler, and budgets)
- **AND** a `FluentResult` SHALL be returned with:
  - `satisfiable` boolean
  - `example` containing the witness or counterexample (unwrapped from FluentPick)
  - `seed` for reproducibility
  - `statistics` describing execution metrics
  - `outcome` distinguishing sampled passes, witnesses, counterexamples, and exhausted searches

#### Scenario: Check orchestration responsibilities
- **WHEN** `check()` orchestrates execution
- **THEN** it SHALL:
  - Build the execution engine from the configured strategy (Explorer, Shrinker, Sampler, budgets, RNG)
  - Execute exploration (and shrinking if necessary)
  - Aggregate raw execution data into `FluentStatistics` using a dedicated `StatisticsAggregator`
  - Construct and return a `FluentResult`
- **AND** it SHALL NOT perform formatting, console output, or framework-specific assertions directly

#### Scenario: Check without observers
- **WHEN** `.check()` is called without any progress or reporting options
- **THEN** the method SHALL execute the property and return a fully-populated `FluentResult`
- **AND** NO progress, logging, or reporting side effects SHALL be produced by default
- **AND** callers SHALL be able to rely solely on assertions over the structured `FluentResult` object

#### Scenario: Observer-based reporting and progress
- **WHEN** progress and reporting are enabled via options
- **THEN** `check()` SHALL delegate to injected observers (e.g., `ProgressReporter`, `ResultReporter`, `Logger`) for:
  - Emitting progress updates
  - Formatting and outputting statistics
  - Logging warnings and debug information
- **AND** the semantics of `FluentResult` and `FluentStatistics` SHALL remain unchanged regardless of observers

#### Scenario: Budget exhausted on universal property
- **WHEN** `.check()` exhausts its test or time budget without finding a counterexample in a scenario with only `forall` quantifiers
- **THEN** the returned FluentResult SHALL have `satisfiable: true`
- **AND** it SHALL mark `completion` as `exhausted` with budget context (tests run, skipped)
- **AND** its `example` SHALL be empty (no counterexample or witness)

#### Scenario: Budget exhausted on existential property
- **WHEN** `.check()` exhausts its test or time budget without finding a satisfying witness in a scenario containing `exists` quantifiers
- **THEN** the returned FluentResult SHALL have `satisfiable: false`
- **AND** it SHALL mark `completion` as `exhausted` with budget context (tests run, skipped)
- **AND** its `example` SHALL be empty (no witness found)

### Requirement: FluentResult Assertion Methods

The `FluentResult` class SHALL provide assertion methods for fluent test verification.

#### Scenario: Assert satisfiable success
- **WHEN** `assertSatisfiable()` is called on a satisfiable result
- **THEN** no error SHALL be thrown
- **AND** the method SHALL return void

#### Scenario: Assert satisfiable failure
- **WHEN** `assertSatisfiable()` is called on an unsatisfiable result
- **THEN** an error SHALL be thrown
- **AND** the error message SHALL include the counterexample or the exhaustion reason
- **AND** the error message SHALL include the seed for reproducibility

#### Scenario: Assert not satisfiable success
- **WHEN** `assertNotSatisfiable()` is called on a result containing a counterexample
- **THEN** no error SHALL be thrown

#### Scenario: Assert not satisfiable failure
- **WHEN** `assertNotSatisfiable()` is called on a satisfiable result
- **THEN** an error SHALL be thrown
- **AND** the error message SHALL include the found example

#### Scenario: Assert example match
- **WHEN** `assertExample(expected)` is called
- **AND** the result example matches the expected partial object
- **THEN** no error SHALL be thrown

#### Scenario: Assert example mismatch
- **WHEN** `assertExample(expected)` is called
- **AND** the result example does not match the expected partial object
- **THEN** an error SHALL be thrown
- **AND** the error message SHALL indicate which properties differ

#### Scenario: Custom error message
- **WHEN** an assertion method is called with a custom message
- **THEN** the custom message SHALL be included in any thrown error

#### Scenario: Assert completion status
- **WHEN** `assertComplete()` is called on a result with `completion` equal to `complete`
- **THEN** no error SHALL be thrown
- **AND** the method SHALL return void

#### Scenario: Assert completion failure on exhaustion
- **WHEN** `assertComplete()` is called on a result with `completion` equal to `exhausted`
- **THEN** an error SHALL be thrown
- **AND** the error message SHALL indicate the run was incomplete due to budget exhaustion

#### Scenario: Assert absence after an inconclusive search
- **WHEN** an existential search exhausts its samples without finding a witness, including under a universal quantifier
- **THEN** the result SHALL be exhausted
- **AND** `assertNotSatisfiable()` and `assertCounterExample({})` SHALL throw and explain the exhaustion
