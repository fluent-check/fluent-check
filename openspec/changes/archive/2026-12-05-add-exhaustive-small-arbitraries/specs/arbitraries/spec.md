## ADDED Requirements

### Requirement: Arbitrary Enumeration

An arbitrary that supports exact enumeration SHALL provide a restartable iterable of picks covering its domain through `enumerate()`.

#### Scenario: Enumerable domain
- **WHEN** an integer with safe bounds, a constant, a boolean, an explicit choice, or an empty arbitrary is enumerated
- **THEN** iterating the result SHALL visit every value admitted by the arbitrary
- **AND** mapped finite picks SHALL preserve their generation provenance

#### Scenario: Unknown enumeration
- **WHEN** an arbitrary cannot provide an exact enumeration
- **THEN** `enumerate()` SHALL return `undefined` even when `size()` is available
