# Change: Calibrate confidence and coverage checks

## Why

Counting every Cartesian-product evaluation as a separate random draw can inflate confidence. Treating an interval that spans a coverage target as proof can certify an unmeasured target.

## What Changes

- Use direct independent universal draws for inference, with replacement and without early censoring of coverage counts.
- Base confidence stopping on the first-failure test of a configured pass-rate threshold.
- Report met, missed, and inconclusive coverage from fixed-size binomial intervals.
- Keep exact, nested, and other explicit strategies available for their own execution contracts.
