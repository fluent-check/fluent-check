## MODIFIED Requirements

### Requirement: Filter Transformation

The system SHALL provide a `filter(predicate)` method to constrain generated values.

#### Scenario: Filter values
- **WHEN** `fc.integer().filter(n => n % 2 === 0)` is called
- **THEN** only even numbers are generated

#### Scenario: Corner cases filtered
- **WHEN** a filter is applied
- **THEN** corner cases that don't pass the filter SHALL be excluded

#### Scenario: Return type is estimated
- **WHEN** `filter()` is called on any arbitrary
- **THEN** the return type SHALL be `EstimatedSizeArbitrary<A>`
- **AND** calling `.size()` on the result SHALL return `EstimatedSize`

#### Scenario: Bounded rejection sampling
- **WHEN** a filter rejects repeated random candidates
- **THEN** its constructor SHALL use at most ten candidates for warmup
- **AND** a pick SHALL spend at most the configured internal rejection budget shared by nested filters
- **AND** reaching that limit SHALL produce an unavailable pick
