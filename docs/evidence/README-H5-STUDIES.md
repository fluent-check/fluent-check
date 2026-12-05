# Adaptive Priors Research (Studies H5-B, H5-C, H5-D) - Documentation Index

## Quick Navigation

**TL;DR**: Adaptive priors **do not work** (33% accuracy). Current Cold Start implementation is optimal. See [adaptive-priors-summary.md](adaptive-priors-summary.md) for executive summary.

---

## Documentation Structure

### 📊 Executive Summary
**File**: [adaptive-priors-summary.md](adaptive-priors-summary.md) (262 lines)
**Purpose**: Quick overview of findings, recommendations, and next steps
**Read time**: 5-10 minutes
**Key sections**:
- What we investigated (3 studies, 109,600 trials)
- Key findings (adaptive priors failed, cold start validated)
- Recommendations (keep current implementation)
- Study H5-E proposal (pattern recognition alternative)

### 📈 Comprehensive Analysis
**File**: [adaptive-priors-findings.md](adaptive-priors-findings.md) (335 lines)
**Purpose**: Detailed statistical analysis of all three studies
**Read time**: 15-20 minutes
**Key sections**:
- Study H5-B: Directional priors (detection accuracy = 33%)
- Study H5-C: Warmup sample size (no improvement with more samples)
- Study H5-D: Real-world shift distribution (63.6% shift up)
- Unified analysis (why adaptive failed, why cold start works)
- Reproduction instructions

### ✅ Completed Research: Study H5-E
**File**: [pattern-recognition-findings.md](pattern-recognition-findings.md) (Accuracy)
**File**: [pattern-shrinking-performance-findings.md](pattern-shrinking-performance-findings.md) (Performance)
**Purpose**: Validation of pattern-aware shrinking
**Read time**: 10-15 minutes
**Key sections**:
- Phase 1: Detection accuracy (84% overall, 100% for thresholds)
- Phase 2: Performance impact (~90% improvement in correctness)
- Implementation: Experimental opt-in via `withPatternShrinking()`
- Follow-up: [Search soundness and candidate prioritization](../research/shrink-candidate-prioritization.md)

### 🗺️ Research Journey
**File**: [RESEARCH-JOURNEY.md](RESEARCH-JOURNEY.md) (420 lines)
**Purpose**: Chronicle of research evolution and decision points
**Read time**: 15-20 minutes
**Key sections**:
- Timeline of discovery (Study I → I-B → I-C → I-D → H5-B → H5-C → H5-D)
- Evolution of understanding (belief → data → insight)
- Key insights discovered
- Decision points and outcomes
- Research efficiency metrics (8 studies, 6 hypotheses rejected, 3 confirmed)
- Lessons learned about methodology

### 🔄 Integration with Main Documentation
**File**: [warm-start-findings.md](warm-start-findings.md) (updated)
**Purpose**: Central document for all warm-start shrinking research
**Updates**: Added Study H5-E proposal section with cross-references

---

## Study Implementations

### Study H5-B: Directional Priors
**Script**: `scripts/evidence/directional-priors.study.ts`
**Analysis**: `analysis/directional_priors.py`
**Data**: `docs/evidence/raw/directional-priors.csv` (33,600 trials)
**Figures**:
- `directional-priors-coverage.png` - Coverage by strategy and scenario
- `directional-priors-tradeoff.png` - Detection vs coverage trade-off
- `directional-priors-selection.png` - Prior selection distribution

**Run it**:
```bash
QUICK_MODE=1 npx tsx scripts/evidence/directional-priors.study.ts
source analysis/.venv/bin/activate
python3 analysis/directional_priors.py
```

### Study H5-C: Warmup Sample Size
**Script**: `scripts/evidence/warmup-sample-size.study.ts`
**Analysis**: `analysis/warmup_sample_size.py`
**Data**: `docs/evidence/raw/warmup-sample-size.csv` (64,000 trials)
**Figures**:
- `warmup-sample-size-detection.png` - Detection accuracy by sample size
- `warmup-sample-size-coverage.png` - Coverage by sample size
- `warmup-sample-size-ci-width.png` - CI width trends
- `warmup-sample-size-efficiency.png` - Marginal gains analysis

**Run it**:
```bash
QUICK_MODE=1 npx tsx scripts/evidence/warmup-sample-size.study.ts
source analysis/.venv/bin/activate
python3 analysis/warmup_sample_size.py
```

### Study H5-D: Real-World Shift Distribution
**Script**: `scripts/evidence/real-world-shift.study.ts`
**Analysis**: `analysis/real_world_shift.py`
**Data**: `docs/evidence/raw/real-world-shift.csv` (12,000 trials)
**Figures**:
- `real-world-shift-distribution.png` - Overall shift frequencies
- `real-world-shift-analysis.png` - Multi-panel analysis by predicate type

**Run it**:
```bash
QUICK_MODE=1 npx tsx scripts/evidence/real-world-shift.study.ts
source analysis/.venv/bin/activate
python3 analysis/real_world_shift.py
```

---

## Key Findings at a Glance

### ✗ What Doesn't Work

1. **Adaptive prior selection** (Study H5-B)
   - Detection accuracy: 33.3% (random guessing)
   - Selected Beta(2,1) in 100% of trials regardless of true shift
   - Pilot sampling is fundamentally flawed (biased by cold start)

2. **More warmup samples** (Study H5-C)
   - Detection accuracy plateaus at 40% for all sample sizes (3-50)
   - More samples DEGRADE coverage (92% → 58% for shift_down)
   - Mechanism is broken, not just under-sampled

3. **Spatial-aware priors** (Study I-D, referenced)
   - No benefit over simple cold start
   - Added complexity without coverage improvement

### ✓ What Works

1. **Cold Start Beta(2,1)** (Study H5-D)
   - Empirically justified: 63.6% of predicates shift up
   - Achieves 95%+ coverage across all scenarios
   - Simple (no tuning parameters)

2. **Constructor warmup (10 samples)** (Study I-B, referenced)
   - Essential for calibration (82% → 95% coverage)
   - Provides immediate correction from child distribution
   - Low cost (10 samples) for high benefit

### ? What Might Work

1. **Pattern recognition** (Study H5-E proposal)
   - Different problem: Shrinking strategy, not priors
   - Expected detection: 70-85% accuracy
   - Expected benefit: 30% reduction in rejection samples
   - Status: Needs Phase 1 validation

---

## Recommendations by Role

### For Developers (Using fluent-check)

**Read**: [adaptive-priors-summary.md](adaptive-priors-summary.md) - Section "Recommendations"

**Key takeaway**: The current implementation is optimal. If you experience slow shrinking with filters:
- Prefer: `fc.integer(51, 100)` (constrained domain)
- Over: `fc.integer(0, 100).filter(x => x > 50)` (filtered domain)
- Reason: Shrinking moves toward 0, away from valid region [51, 100]

### For Maintainers (Working on fluent-check)

**Read**:
1. [adaptive-priors-summary.md](adaptive-priors-summary.md) - Full document
2. [adaptive-priors-findings.md](adaptive-priors-findings.md) - For technical details
3. [study-h5e-plausibility.md](study-h5e-plausibility.md) - If considering pattern recognition

**Key takeaways**:
- No changes to `FilteredArbitrary` warm start logic recommended
- Beta(2,1) prior is empirically justified (not arbitrary)
- Constructor warmup (10 samples) is essential (do not remove)
- Pattern recognition is a possible future direction (needs validation)

### For Researchers (Investigating PBT shrinking)

**Read**: All documents in order:
1. [RESEARCH-JOURNEY.md](RESEARCH-JOURNEY.md) - Understand evolution
2. [adaptive-priors-findings.md](adaptive-priors-findings.md) - See methodology
3. [study-h5e-plausibility.md](study-h5e-plausibility.md) - Consider alternatives
4. [adaptive-priors-summary.md](adaptive-priors-summary.md) - Synthesis

**Key insights**:
- Acceptance rate is too noisy for adaptive prior selection
- Spatial structure (value distributions) is more robust signal
- Real-world predicates shift UP 63.6% of the time
- Shrinking toward zero is often misaligned with predicates
- Pattern recognition addresses ergonomics, not just statistics

---

## Decision Points

### Decision 1: Keep or Change Current Implementation?
**Answer**: KEEP
**Confidence**: Very high (109,600 trials)
**Documentation**: [adaptive-priors-summary.md](adaptive-priors-summary.md) - Section "Recommendations"

### Decision 2: Pursue Pattern Recognition (Study H5-E)?
**Answer**: ✅ COMPLETED & ADOPTED
**Confidence**: High (verified with n=2100 accuracy trials and n=800 performance trials)
**Documentation**: [pattern-shrinking-performance-findings.md](pattern-shrinking-performance-findings.md)

**Outcome**:
- **Accuracy**: 84% overall, 100% for Thresholds
- **Performance**: 36% → 68% correctness for threshold predicates
- **Current setting**: Opt-in via `withPatternShrinking()` after the [search soundness review](../research/shrink-candidate-prioritization.md)

### Decision 3: Document Ergonomic Trade-offs?
**Answer**: YES (regardless of H5-E outcome)
**Confidence**: High (observed problem is real)
**Documentation**: See [study-h5e-plausibility.md](study-h5e-plausibility.md) - Section "Alternative: Ergonomic Documentation"

**Action items**:
1. Add section to user docs explaining filter performance
2. Provide examples of fast vs slow filter patterns
3. Recommend domain constraints when possible

---

## Data Availability

All raw data is preserved for reproducibility:

```
docs/evidence/raw/
├── directional-priors.csv       33,600 rows × 19 columns
├── warmup-sample-size.csv       64,000 rows × 21 columns
└── real-world-shift.csv         12,000 rows × 18 columns

Total: 109,600 trials, ~5.8 MB CSV data
```

**Column schemas**: See individual study files for metadata

**Preservation**: Committed to git repository (do not delete)

**Reanalysis**: Python scripts in `analysis/` can regenerate all figures and statistics

---

## Reproduction Checklist

To fully reproduce all findings:

- [ ] Install Python dependencies: `pip install pandas numpy matplotlib seaborn scipy`
- [ ] Run Study H5-B: `QUICK_MODE=1 npx tsx scripts/evidence/directional-priors.study.ts`
- [ ] Analyze H5-B: `python3 analysis/directional_priors.py`
- [ ] Run Study H5-C: `QUICK_MODE=1 npx tsx scripts/evidence/warmup-sample-size.study.ts`
- [ ] Analyze H5-C: `python3 analysis/warmup_sample_size.py`
- [ ] Run Study H5-D: `QUICK_MODE=1 npx tsx scripts/evidence/real-world-shift.study.ts`
- [ ] Analyze H5-D: `python3 analysis/real_world_shift.py`
- [ ] Verify all 9 figures generated in `docs/evidence/figures/`
- [ ] Compare output to documented findings

**Expected runtime**:
- QUICK_MODE: ~5-10 minutes total (100 trials per config)
- Full mode: ~30-60 minutes total (400 trials per config)

**Expected output**:
- 3 CSV files in `docs/evidence/raw/`
- 9 PNG figures in `docs/evidence/figures/`
- Console output matching documented statistics

---

## Questions?

### Where do I start?
Start with [adaptive-priors-summary.md](adaptive-priors-summary.md) (5-10 minute read).

### I want the full story
Read [RESEARCH-JOURNEY.md](RESEARCH-JOURNEY.md) to understand the evolution.

### I need statistical details
See [adaptive-priors-findings.md](adaptive-priors-findings.md) for comprehensive analysis.

### Should we do Study H5-E?
See [study-h5e-plausibility.md](study-h5e-plausibility.md) for detailed cost/benefit analysis.

### How were these studies designed?
See the TypeScript study files in `scripts/evidence/` for power analysis and methodology.

### Can I trust these results?
Yes. Each study includes:
- Power analysis (400 trials per config for ±5% detection with 95% confidence)
- Wilson confidence intervals (proper binomial proportion CIs)
- Multiple scenario coverage (shift_up, no_shift, shift_down)
- Real-world predicate testing (Study H5-D)
- Reproducible scripts (all code preserved)

---

## Citation

If referencing this research:

```
Adaptive Priors for Warm Start Shrinking in Property-Based Testing (2024)
Studies H5-B (Directional Priors), H5-C (Warmup Sample Size), H5-D (Real-World Shift Distribution)
Total: 109,600 trials across 3 studies
Finding: Adaptive priors do not work (33% detection accuracy)
Recommendation: Cold Start Beta(2,1) + constructor warmup (10 samples)
Repository: fluent-check/docs/evidence/
```

---

## Changelog

**2024-01-03**: Initial documentation created
- Added adaptive-priors-findings.md (comprehensive analysis)
- Added study-h5e-plausibility.md (future research proposal)
- Added adaptive-priors-summary.md (executive summary)
- Added RESEARCH-JOURNEY.md (research evolution chronicle)
- Added README-H5-STUDIES.md (this index)
- Updated warm-start-findings.md (added H5-E reference)

**Future updates**: Will be logged here if H5-E is pursued or new insights emerge.
