/**
 * Study H5-E: Statistical Pattern Recognition for Predicate-Aware Shrinking (Phase 1)
 *
 * Research Question:
 * Can we detect predicate patterns from sampling behavior alone (without explicit predicate analysis)
 * and use this information to guide shrinking toward valid regions?
 *
 * Phase 1 Goal:
 * Validate pattern detection accuracy on realistic predicates (from Study H5-D)
 * without modifying the actual shrinking logic yet.
 */

import * as fc from '../../src/index.js'
import { ExperimentRunner, getSeed, getSampleSize, mulberry32 } from './runner.js'
import path from 'path'

// --- Interfaces ---

export interface SpatialStatistics {
  passingValues: number[]
  failingValues: number[]
  domainMin: number
  domainMax: number
}

export type PatternType = 
  | 'lower_threshold' 
  | 'upper_threshold' 
  | 'range' 
  | 'proportional' 
  | 'disjoint' 
  | 'unknown'

export interface DetectedPattern {
  type: PatternType
  confidence: number        // 0.0 to 1.0
  shrinkTarget?: number     // Suggested shrinking target
}

export interface PatternRecognitionResult {
  trialId: number
  seed: number
  predicateType: string
  predicateName: string
  sampleSize: number
  passingCount: number
  failingCount: number
  detectedType: string
  detectedConfidence: number
  detectedTarget: string // "undefined" or number
  expectedType: string
  isCorrect: boolean
  isCorrectType: boolean
}

export interface PatternRecognitionParams {
  predicateType: string
  predicateName: string
  domainMin: number
  domainMax: number
  predicate: (x: number) => boolean
  expectedPattern: PatternType
  sampleBudget: number
}

// --- Pattern Detection Logic ---

function detectPattern(stats: SpatialStatistics): DetectedPattern {
  const { passingValues, failingValues, domainMin, domainMax } = stats
  
  if (passingValues.length < 5) {
    return { type: 'unknown', confidence: 0 }
  }

  // Sort values for analysis
  const passes = [...passingValues].sort((a, b) => a - b)
  const fails = [...failingValues].sort((a, b) => a - b)

  const minPass = passes[0]
  const maxPass = passes[passes.length - 1]
  
  // If no failures, we can't learn boundaries
  if (fails.length === 0) {
    return { type: 'unknown', confidence: 0 }
  }

  const minFail = fails[0]
  const maxFail = fails[fails.length - 1]
  
  // Gap analysis
  // We use a small gap because in integer domains, the boundary is sharp (e.g. >0 means 1 vs 0)
  const gap = 1

  // 1. Lower Threshold Pattern (x > k)
  // Signature: All passing values > all failing values
  if (minPass >= maxFail + gap) {
    return {
      type: 'lower_threshold',
      confidence: 0.9,
      shrinkTarget: minPass
    }
  }

  // 2. Upper Threshold Pattern (x < k)
  // Signature: All passing values < all failing values
  if (maxPass <= minFail - gap) {
    return {
      type: 'upper_threshold',
      confidence: 0.9,
      shrinkTarget: maxPass
    }
  }

  // Check for interleaving (Proportional)
  // If ranges overlap significantly, it's likely proportional/modulo
  const rangesOverlap = (minPass < maxFail) && (maxPass > minFail)
  
  if (rangesOverlap) {
    // 3. Range Pattern (Inner Range: a <= x <= b)
    // Signature: Passes are "inside" the failure range.
    // i.e. We have failures below AND failures above.
    const failsBelow = fails.some(f => f < minPass)
    const failsAbove = fails.some(f => f > maxPass)
    
    if (failsBelow && failsAbove) {
       // Check if passes are contiguous (no fails inside the pass range)
       const failsInsidePassRange = fails.some(f => f >= minPass && f <= maxPass)
       
       if (!failsInsidePassRange) {
         return {
           type: 'range',
           confidence: 0.8,
           shrinkTarget: minPass // or maxPass
         }
       } else {
         // Fails inside the pass range -> Interleaved -> Proportional
         return {
            type: 'proportional',
            confidence: 0.7,
            shrinkTarget: undefined
         }
       }
    }
    
    // If we only have fails on one side, it should have been caught by Threshold checks
    // UNLESS the gap is small or non-existent (interleaved at boundary).
    // But we already checked strict thresholds.
    
    // 4. Proportional / Interleaved
    // If we are here, we have overlap and it's not a clean inner range.
    return {
        type: 'proportional',
        confidence: 0.6,
        shrinkTarget: undefined
    }
  }

  // If we get here, ranges are disjoint but in a way not caught by thresholds?
  // e.g. Failures < Passes (LowerThreshold) or Passes < Failures (UpperThreshold).
  // We covered those.
  
  // Maybe Disjoint (Passes < Fails < Passes)?
  // minPass < minFail AND maxPass > maxFail
  // Passes surround failures (Hole pattern)
  if (minPass < minFail && maxPass > maxFail) {
      // This is a "Hole" or "Not Range" (x < a || x > b)
      return {
          type: 'unknown', // or 'disjoint'
          confidence: 0.5
      }
  }

  return { type: 'unknown', confidence: 0 }
}

// --- Scenarios (Adapted from Study H5-D) ---

function getScenarios(): Omit<PatternRecognitionParams, 'sampleBudget'>[] {
  return [
    // Thresholds
    {
      predicateType: 'numeric_range',
      predicateName: 'positive_gt_0',
      domainMin: -100,
      domainMax: 100,
      predicate: (x: number) => x > 0,
      expectedPattern: 'lower_threshold'
    },
    {
      predicateType: 'numeric_range',
      predicateName: 'negative_lt_0',
      domainMin: -100,
      domainMax: 100,
      predicate: (x: number) => x < 0,
      expectedPattern: 'upper_threshold'
    },
    
    // Range
    {
      predicateType: 'numeric_range',
      predicateName: 'in_range_10_90',
      domainMin: 0,
      domainMax: 100,
      predicate: (x: number) => x >= 10 && x <= 90,
      expectedPattern: 'range'
    },
    
    // Proportional (Divisibility)
    {
      predicateType: 'numeric_divisibility',
      predicateName: 'even',
      domainMin: 0,
      domainMax: 100,
      predicate: (x: number) => x % 2 === 0,
      expectedPattern: 'proportional'
    },
    
    // Composite (likely Proportional or Unknown in simple detector)
    {
      predicateType: 'numeric_composite',
      predicateName: 'small_or_even',
      domainMin: 0,
      domainMax: 100,
      predicate: (x: number) => x < 30 || x % 2 === 0,
      expectedPattern: 'unknown' // or proportional, it's messy
    },
    
    // Boundary
    {
      predicateType: 'boundary',
      predicateName: 'gte_25',
      domainMin: 0,
      domainMax: 100,
      predicate: (x: number) => x >= 25,
      expectedPattern: 'lower_threshold'
    },
    
    // Validation
    {
      predicateType: 'validation',
      predicateName: 'valid_age',
      domainMin: -50,
      domainMax: 150,
      predicate: (x: number) => x >= 0 && x <= 120,
      expectedPattern: 'range'
    }
  ]
}

// --- Runner ---

function runTrial(
  params: PatternRecognitionParams,
  trialId: number,
  indexInConfig: number
): PatternRecognitionResult {
  const {
    predicateType,
    predicateName,
    domainMin,
    domainMax,
    predicate,
    expectedPattern,
    sampleBudget
  } = params

  const seed = getSeed(indexInConfig)
  const generator = mulberry32(seed)
  
  // Collect stats
  const stats: SpatialStatistics = {
    passingValues: [],
    failingValues: [],
    domainMin,
    domainMax
  }

  const arb = fc.integer(domainMin, domainMax)
  
  for (let i = 0; i < sampleBudget; i++) {
    const pick = arb.pick(generator)
    if (pick) {
        const val = pick.value
        if (predicate(val)) {
            stats.passingValues.push(val)
        } else {
            stats.failingValues.push(val)
        }
    }
  }

  // Run detection
  const result = detectPattern(stats)

  // Validate
  const isCorrectType = result.type === expectedPattern
  // We consider it "correct" if it matches expected OR if expected was unknown/ambiguous and we got low confidence
  // But for strict accuracy, let's check type match.
  // Exception: 'range' and 'threshold' can overlap if bounds are near edges, but we defined clear scenarios.
  
  // Special case: Composite 'small_or_even' is technically proportional-ish but also threshold-ish.
  // We'll trust the explicit expectedPattern.

  return {
    trialId,
    seed,
    predicateType,
    predicateName,
    sampleSize: sampleBudget,
    passingCount: stats.passingValues.length,
    failingCount: stats.failingValues.length,
    detectedType: result.type,
    detectedConfidence: result.confidence,
    detectedTarget: result.shrinkTarget !== undefined ? String(result.shrinkTarget) : 'undefined',
    expectedType: expectedPattern,
    isCorrect: isCorrectType, // Basic strict check
    isCorrectType
  }
}

async function runPatternRecognitionStudy(): Promise<void> {
  const params: PatternRecognitionParams[] = []
  const scenarios = getScenarios()
  // Test with small and medium sample sizes to see how sensitive detection is
  const sampleBudgets = [20, 50, 100]

  for (const scenario of scenarios) {
    for (const budget of sampleBudgets) {
      params.push({
        ...scenario,
        sampleBudget: budget
      })
    }
  }

  const configCount = params.length
  
  const runner = new ExperimentRunner<PatternRecognitionParams, PatternRecognitionResult>({
    name: 'Study H5-E: Pattern Recognition Accuracy',
    outputPath: path.join(process.cwd(), 'docs/evidence/raw/pattern-recognition.csv'),
    csvHeader: [
      'trial_id', 'seed', 'predicate_type', 'predicate_name',
      'sample_size', 'passing_count', 'failing_count',
      'detected_type', 'detected_confidence', 'detected_target',
      'expected_type', 'is_correct'
    ],
    trialsPerConfig: getSampleSize(100, 50), // 100 trials per config
    resultToRow: (r: PatternRecognitionResult) => [
      r.trialId, r.seed, r.predicateType, r.predicateName,
      r.sampleSize, r.passingCount, r.failingCount,
      r.detectedType, r.detectedConfidence.toFixed(2), r.detectedTarget,
      r.expectedType, r.isCorrect ? 'true' : 'false'
    ],
    preRunInfo: () => {
      console.log('Study H5-E Phase 1: Pattern Recognition Accuracy')
      console.log(`Configurations: ${configCount}`)
    }
  })

  await runner.run(params, (p, id, idx) => runTrial(p, id, idx))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runPatternRecognitionStudy()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Error:', err)
      process.exit(1)
    })
}

export { runPatternRecognitionStudy }
