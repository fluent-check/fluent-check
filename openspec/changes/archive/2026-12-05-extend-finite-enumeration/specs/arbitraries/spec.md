## MODIFIED Requirements

### Requirement: Arbitrary Enumeration

An arbitrary that supports exact enumeration SHALL provide a restartable iterable of picks covering its domain through `enumerate()`.

#### Scenario: Enumerable domain
- **WHEN** an integer with safe bounds, a constant, a boolean, an explicit choice, or an empty arbitrary is enumerated
- **THEN** iterating the result SHALL visit every value admitted by the arbitrary
- **AND** mapped finite picks SHALL preserve their generation provenance

#### Scenario: Unknown enumeration
- **WHEN** an arbitrary cannot provide an exact enumeration, including a non-constant real range
- **THEN** `enumerate()` SHALL return `undefined` even when `size()` is available

#### Scenario: Composed finite domains
- **WHEN** a tuple, record, or union is composed entirely of enumerable arbitraries
- **THEN** enumeration SHALL return the Cartesian product or union as appropriate
- **AND** each pick SHALL retain its component values and their original values
- **AND** iteration SHALL generate combinations on demand

#### Scenario: Empty product
- **WHEN** a tuple or record has an empty component
- **THEN** its exact enumeration SHALL be empty
