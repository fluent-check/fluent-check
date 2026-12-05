## ADDED Requirements

### Requirement: Exhaustive Quantified Search

The system SHALL support opt-in exact quantified search over explicitly enumerable bindings.

#### Scenario: Complete proof
- **WHEN** `.withExhaustive()` is used with enumerable bindings
- **THEN** the runner SHALL evaluate the quantifiers in their declared order
- **AND** universal success and existential refutation SHALL require all their branches to be resolved
- **AND** a verified existential witness or universal counterexample MAY decide a branch early

#### Scenario: Unresolved branch
- **WHEN** the search lacks an enumeration, runs out of budget, or cannot decide the formula because of discarded cases
- **THEN** the result SHALL be exhausted and explain the reason

#### Scenario: Proof evidence
- **WHEN** an exact decision has decisive leading bindings
- **THEN** the result SHALL preserve those bindings
- **AND** proof of unsatisfiability across branches SHALL be distinguishable from a concrete counterexample
