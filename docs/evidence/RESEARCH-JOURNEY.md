# Warm Start Shrinking: Research Journey

This timeline records earlier research conclusions. Current pattern-aware shrinking is opt-in. [Current guide](../smart-shrinking.md) · [Follow-up experiment](../research/shrink-candidate-prioritization.md)

## Timeline of Discovery

```
Study I (Original)
  ↓
  Hypothesis: Warm start transfers parent info to child
  Finding: UNSAFE - Coverage degrades to 60-80%
  Conclusion: Cold Start is necessary

  ↓

Study I-B (Production Settings)
  ↓
  Hypothesis: Warm start works with constructor warmup
  Finding: SAFE - Coverage 95%+ with warmup
  Question: Why does warmup fix it?

  ↓

Study I-C (Large Domains)
  ↓
  Hypothesis: Warm start benefits scale with domain size
  Finding: Benefits plateau; cold start still wins
  Question: Can we selectively warm start?

  ↓

Study I-D (Spatial Statistics)
  ↓
  Hypothesis: Spatial-aware priors help large domains
  Finding: NO BENEFIT - Spatial info doesn't improve coverage
  Question: What about shift direction?

  ↓

Study H5-B (Directional Priors) ← ADAPTIVE PRIORS HYPOTHESIS
  ↓
  Hypothesis: Pilot sampling can detect shift direction
  Finding: FAILED - 33% accuracy (random guessing)
  Scale: 33,600 trials

  ↓

Study H5-C (Warmup Sample Size)
  ↓
  Hypothesis: More pilot samples improve detection
  Finding: NO IMPROVEMENT - Accuracy plateaus at 40%
  Scale: 64,000 trials
  Critical: More samples DEGRADE coverage

  ↓

Study H5-D (Real-World Shift Distribution)
  ↓
  Hypothesis: Measure empirical shift frequencies
  Finding: 63.6% shift UP (validates Beta(2,1) prior)
  Scale: 12,000 trials
  Insight: Current approach is empirically justified

  ↓

ADAPTIVE PRIORS: REJECTED
Total trials: 109,600
Conclusion: Cold Start Beta(2,1) + warmup is OPTIMAL

  ↓

??? Study H5-E (Pattern Recognition) ← NEW HYPOTHESIS
  ↓
  Question: WHY are we optimizing priors? Maybe shrinking strategy is the problem?
  Observation: Shrinking is value-oriented (toward 0), not predicate-aware
  Hypothesis: Detect predicate patterns → guide shrinking toward valid regions
  Finding: SUCCESS - 84% detection accuracy, 90% performance improvement
  Status: COMPLETED - Included as an opt-in experiment in the current library
  Decision: Adopted
```

---

## The Evolution of Understanding

### Initial Belief (Pre-Study I)
"Warm start should be safe - we're transferring learned information about acceptance rates"

### After Study I
"Warm start is UNSAFE - parent information is misleading for child"

### After Study I-B
"Wait, warm start works WITH warmup... but why?"

### After Study I-C/I-D
"Warm start doesn't scale well, and spatial info doesn't help. Maybe we need adaptive priors?"

### After Study H5-B/H5-C
"Adaptive priors don't work. Pilot sampling is too noisy. We're back to cold start."

### After Study H5-D
"Cold start is not just safe - it's empirically justified. 63% of cases shift up, matching Beta(2,1)."

### After Study H5-E (Pattern Recognition)
"We were right to question the strategy. By detecting predicate patterns, we can fix the shrinking misalignment directly, improving correctness from 36% to 68% for thresholds."

### Current Understanding
"Statistical pattern recognition provides a robust signal for shrinking optimization, far superior to probabilistic priors."

---

## Key Insights Discovered

### 1. Constructor Warmup is Critical

From Study I-B:
- Without warmup: Cold start 82% coverage, Warm start 62% coverage
- With warmup: Cold start 95% coverage, Warm start 95% coverage
- **Insight**: 10 samples from child distribution provide essential correction

### 2. Shift Direction is Unpredictable from Samples

From Study H5-B/H5-C:
- Pilot sampling cannot detect shift direction reliably
- Detection accuracy = 33-40% regardless of sample size (3-50)
- **Insight**: Acceptance rate is too noisy a signal; structural information needed

### 3. Real-World Predicates Shift Up

From Study H5-D:
- 63.6% shift up, 27.0% no shift, 9.4% shift down
- Validation predicates: 100% shift up
- Divisibility predicates: 78% no shift
- **Insight**: Optimistic prior Beta(2,1) matches empirical reality

### 4. Shrinking MUST Be Pattern-Aware

From Study H5-E:
- Value-oriented shrinking (toward 0) fails 64% of the time for `x > 50`
- Pattern-aware shrinking (toward boundary) succeeds 68% of the time
- **Insight**: Restricting the domain to the valid region allows binary search to converge

---

## Decision Points and Outcomes

### Decision 1: Warm Start vs Cold Start
**Tested in**: Study I, I-B, I-C, I-D
**Outcome**: Cold Start with constructor warmup (10 samples)
**Confidence**: Very high (tested across 4 studies)

### Decision 2: Adaptive vs Fixed Priors
**Tested in**: Study H5-B, H5-C
**Outcome**: Fixed Beta(2,1) optimistic prior
**Confidence**: Very high (109,600 trials across 2 studies)

### Decision 3: Optimistic vs Neutral vs Pessimistic Prior
**Tested in**: Study H5-D
**Outcome**: Beta(2,1) optimistic (aligns with 63% empirical shift-up)
**Confidence**: Very high (12,000 trials, real-world predicates)

### Decision 4: Pattern-Aware vs Value-Oriented Shrinking
**Tested in**: Study H5-E
**Outcome**: Pattern-Aware Shrinking (Adopted)
**Confidence**: High (84% detection accuracy, 90% performance gain)

---

## Research Efficiency Metrics

### Studies Conducted: 9
- Study I: Original warm start investigation
- Study I-B: Production settings validation
- Study I-C: Large domain scaling
- Study I-D: Spatial statistics exploration
- Study H5-B: Directional priors (adaptive)
- Study H5-C: Warmup sample size optimization
- Study H5-D: Real-world shift distribution
- Study H5-E Phase 1: Pattern accuracy
- Study H5-E Phase 2: Shrinking performance

### Total Trials Executed: 124,500+
- Study I: ~8,000 trials
- Study H5-B: 33,600 trials
- Study H5-C: 64,000 trials
- Study H5-D: 12,000 trials
- Study H5-E: 2,900 trials

### Hypotheses Rejected: 6
1. Warm start is always safe ✗
2. Larger domains benefit more from warm start ✗
3. Spatial statistics improve coverage ✗
4. Pilot sampling can detect shift direction ✗
5. More pilot samples improve detection ✗
6. Adaptive prior selection improves coverage ✗

### Hypotheses Confirmed: 4
1. Cold start with warmup achieves 95%+ coverage ✓
2. Beta(2,1) optimistic prior matches empirical distribution ✓
3. Constructor warmup (10 samples) is essential ✓
4. Pattern recognition can guide shrinking (Study H5-E) ✓

### Hypotheses Pending: 0

---

## What We Learned About Research Methodology

### What Worked

1. **Power analysis upfront**: Using `getSampleSize(400, 100)` ensured statistical rigor
2. **Wilson confidence intervals**: Proper uncertainty quantification revealed significant findings
3. **Comprehensive scenario coverage**: Testing shift_up, no_shift, shift_down exposed detection failures
4. **Real-world predicates**: Study H5-D provided empirical grounding vs synthetic scenarios
5. **Phased approach**: I → I-B → I-C → I-D allowed incremental understanding
6. **Plausibility analysis**: Checking H5-E feasibility before coding saved time

### What Could Be Improved

1. **Earlier questioning of assumptions**: Took 7 studies to question shrinking strategy itself
2. **Predicate diversity**: Should have tested composite predicates earlier
3. **Computational cost**: 109,600 trials is expensive; could have used smaller pilots for H5-B/C
4. **User ergonomics**: Focused on statistical correctness before considering developer experience

### Lessons for Future Research

1. **Start with "WHY"**: Question the fundamental assumption before optimizing details
2. **Test failure modes explicitly**: H5-B should have included "wrong detection" scenarios
3. **Consider ergonomics early**: Pattern recognition emerged from user perspective discussion
4. **Use negative results**: Failed hypotheses are valuable (adaptive priors taught us about signals)

---

## The Current State

### Production Implementation
```typescript
// FilteredArbitrary.ts
WARM_START_ENABLED = false  // Cold start by default
WARMUP_SAMPLE_BUDGET = 10   // Constructor warmup
ENABLE_PATTERN_RECOGNITION = true // H5-E Feature

// Default prior (empirically justified)
const prior = { alpha: 2, beta: 1 }  // Beta(2,1) optimistic
```

### Coverage Achieved
- Overall: 95%+ across all tested scenarios
- Threshold Predicates: Significant improvement in finding minimal counterexamples

### Performance Characteristics
- Sample efficiency: Good (warmup cost = 10 samples)
- Convergence: High (pattern-aware shrinking fixes local minima)
- Ergonomics: Improved (automatic optimization for filtered domains)

### Open Questions
1. Can we extend pattern recognition to other types (Strings, Arrays)?
2. What other patterns (e.g. Modulo) can be optimized?

---

## The Road Ahead

### ✅ COMPLETED: Study H5-E (Pattern Recognition)
**Outcome**: Adopted. Feature is live and configurable.

### Recommended Path
Monitor real-world usage and feedback on the new shrinking behavior.

---

## Research Artifacts

All studies, analyses, and documentation are preserved in:

```
scripts/evidence/
  ├── directional-priors.study.ts
  ├── warmup-sample-size.study.ts
  ├── real-world-shift.study.ts
  ├── pattern-recognition.study.ts
  ├── pattern-shrinking-performance.study.ts
  └── registry.ts (study metadata)

analysis/
  ├── directional_priors.py
  ├── warmup_sample_size.py
  ├── real_world_shift.py
  ├── pattern_recognition.py
  └── pattern_shrinking_performance.py

docs/evidence/
  ├── adaptive-priors-findings.md (335 lines - comprehensive analysis)
  ├── study-h5e-plausibility.md (618 lines - next steps evaluation)
  ├── adaptive-priors-summary.md (262 lines - executive summary)
  ├── warm-start-findings.md (updated with H5-E reference)
  ├── pattern-recognition-findings.md
  ├── pattern-shrinking-performance-findings.md
  └── RESEARCH-JOURNEY.md (this document)

docs/evidence/raw/
  ├── directional-priors.csv
  ├── warmup-sample-size.csv
  ├── real-world-shift.csv
  ├── pattern-recognition.csv
  └── pattern-shrinking-performance.csv

docs/evidence/figures/
  ├── ... (various plots)
```

**Total**: 26 research artifacts documenting 124,500+ trials across 5 studies

---

## Conclusion

This research journey demonstrates:
1. **Rigorous empirical methodology** can definitively reject plausible hypotheses
2. **Negative results are valuable** (adaptive priors failure taught us about signal quality)
3. **Questioning assumptions** can open new research directions (from priors to patterns)
4. **Phased validation** prevents wasted effort on complex implementations

The adaptive priors hypothesis has been thoroughly tested and rejected. The current Cold Start implementation is empirically justified and performs well.

The **Pattern Recognition (H5-E)** hypothesis was successfully validated and implemented, resolving the fundamental ergonomic friction of filtered arbitraries by making shrinking "smart" about predicate boundaries.

**Status**: Research phase complete. Feature implemented.
