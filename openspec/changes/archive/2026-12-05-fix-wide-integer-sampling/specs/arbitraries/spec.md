## MODIFIED Requirements

### Requirement: Integer Arbitrary

The system SHALL provide an `integer(min?, max?)` function that creates an arbitrary generating integers within a range.

#### Scenario: Generate bounded integers
- **WHEN** `fc.integer(0, 100)` is called
- **THEN** all generated values SHALL be integers in [0, 100]

#### Scenario: Default bounds
- **WHEN** `fc.integer()` is called without arguments
- **THEN** the range defaults to [MIN_SAFE_INTEGER, MAX_SAFE_INTEGER]

#### Scenario: Sample a wide safe-integer range
- **WHEN** a requested safe-integer range has more than `2^32` possible values
- **THEN** the picker SHALL use two random draws per candidate to reach each requested value with a source that supplies all word pairs
- **AND** it SHALL reject candidates outside the range without losing precision at either endpoint
- **AND** it SHALL report an unavailable pick after 64 rejected candidates

#### Scenario: Empty range
- **WHEN** `fc.integer(10, 5)` is called (min > max)
- **THEN** NoArbitrary SHALL be returned

#### Scenario: Single value
- **WHEN** `fc.integer(5, 5)` is called (min === max)
- **THEN** a constant arbitrary SHALL be returned

#### Scenario: Return type precision
- **WHEN** `fc.integer()` is called
- **THEN** the return type SHALL be `ExactSizeArbitrary<number>`
- **AND** calling `.size()` on the result SHALL return `ExactSize`
