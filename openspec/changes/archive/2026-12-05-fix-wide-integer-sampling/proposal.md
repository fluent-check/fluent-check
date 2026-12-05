# Change: Cover wide safe-integer ranges in random sampling

## Why

The default strategy draws from a generator with a 32-bit state and scales a single 32-bit result to the full safe-integer range. In a 1,000-draw probe, every result from `integer()` had residue 1 modulo `2^22`. A check that filtered for even values could generate no valid tests.

## What Changes

- Use a 128-bit state in the default seeded generator and keep the numeric seed and custom generator APIs.
- Draw a candidate from two words when the range has more than `2^32` values. Reject candidates outside the requested range with a fixed retry limit.
- Keep the single-draw path for small ranges and check coverage of the wide range using exact integer arithmetic in tests.

## Impact

- Affected specs include arbitraries and random generation.
- Existing default seeds generate a new sequence. Use the revision that produced a historical seed to replay its original sequence.
