# Warm Start Shrinking: Experimental Findings

## Executive Summary

We investigated whether transferring the posterior distribution from a parent arbitrary to its shrunk child ("Warm Start") improves size estimation efficiency.

**Conclusion:** **Warm Start should NOT be implemented.**

Experiments confirm that transferring *any* negative evidence from the parent (i.e., a belief that "failures exist") causes catastrophic undercoverage (0%) when the shrunk domain excludes the failure cases (e.g., shrinking from a 50% pass rate region to a 100% pass rate region).

Even "Capped Transfer" (limiting effective sample size to 10) fails to recover coverage after 20 successes, because the transferred prior `Beta(a, b)` with `b > 1` effectively assigns zero probability to `p=1.0`.

## Methodology

*   **Scenarios:**
    *   `Subset`: Parent $P(pass) \approx 0.5$, Child $P(pass) = 1.0$. (Simulates zooming into a valid region).
    *   `Scaled`: Parent $P(pass) \approx 0.5$, Child $P(pass) \approx 0.5$. (Simulates proportional shrinking).
*   **Strategies:**
    *   `Cold`: Reset to `Beta(2, 1)` (effectively `Beta(1,0)` + uniform prior).
    *   `Linear`: Transfer `scale * parent_alpha`, `scale * parent_beta`.
    *   `Capped`: Transfer parent ratio with weight capped at $N=10$.
*   **Ground Truth:** computed by exhaustive enumeration of the child domain.
*   **Metric:** 95% Credible Interval Coverage of the true size.

## Key Results (Subset Scenario)

| Strategy | Child Budget | Coverage | Observation |
| :--- | :--- | :--- | :--- |
| **Cold** | 0 | **100%** | Robust. Broad CI covers `p=1.0`. |
| **Linear (0.5)** | 0 | 0% | Catastrophic failure. |
| **Capped (10)** | 0 | 0% | Catastrophic failure. |
| **Capped (10)** | 5 | 0% | Failure persists despite 5 successes. |
| **Capped (10)** | 20 | 0% | Failure persists despite 20 successes. |

### Why Capped Transfer Fails
In the `Subset` scenario, the parent has a 50% pass rate. A Capped(10) transfer results in a prior roughly `Beta(6, 6)`.
*   `Beta(6, 6)` has a mean of 0.5 and vanishingly small probability mass near 1.0.
*   The true child proportion is 1.0.
*   Even after observing 20 successes, the posterior becomes `Beta(26, 6)`.
*   The Upper Credible Bound of `Beta(26, 6)` is approximately 0.90.
*   The estimated size is $0.90 \times 25 = 22.5$.
*   The true size is $25$.
*   $25 \notin [..., 23]$. Coverage = 0.

## Recommendation

**Stick to Cold Start.**

1.  **Robustness:** Cold start (specifically `Beta(2, 1)`) assigns non-zero density to `p=1.0` (since $\beta=1$). This allows it to correctly cover cases where the filter becomes tautological in the shrunk domain.
2.  **Efficiency:** The existing constructor warm-up (10 samples) already provides a very strong initial estimate ($\alpha=12, \beta=1$ in the subset case) without the baggage of the parent's failures.

**Action Items:**
1.  Remove `WARM_START_SCALE`.
2.  Ensure `FilteredArbitrary` always starts fresh (or uses the 10-sample warm-up, which is safe because it samples from the *child* distribution).
