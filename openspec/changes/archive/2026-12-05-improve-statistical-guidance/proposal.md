# Change: Improve statistical guidance

## Why

The confidence planner and the runner disagree at the stopping boundary. The formatted report drops confidence statistics. Generated coverage can also hide that no matching cases reached the property assertions.

## What Changes

- Share the first-failure sample-size calculation and include the stopping context and bound in statistical reports.
- Track category counts through generation, eligibility, and assertion evaluation. Retain the structured result on a coverage miss.
- Add opt-in coverage decisions at planned looks with an adjusted error budget.
- Demonstrate coverage-guided testing with the recursive tree port. Compare fixed inputs and search budgets against fast-check.
