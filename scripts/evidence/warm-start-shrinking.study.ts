/**
 * Study I: Warm Start Shrinking (Robust)
 *
 * Investigates whether transferring knowledge from parent to child during shrinking
 * improves CI calibration and efficiency compared to Cold Start, under various conditions
 * including distribution shifts and evidence budgets.
 *
 * Key Improvements over V1:
 * - Disables hidden constructor warm-up to test true Cold Start.
 * - Uses exhaustive enumeration for ground truth size.
 * - Sweeps parent budget (prior strength).
 * - Sweeps child budget (recovery speed).
 * - Tests Capped Transfer strategy alongside Linear.
 */

import * as fc from '../../src/index.js'
import { ExperimentRunner, getSeed, getSampleSize, mulberry32 } from './runner.js'
import path from 'path'
import { FilteredArbitrary } from '../../src/arbitraries/FilteredArbitrary.js'

export type WarmStartStrategyType = 'Cold' | 'Linear' | 'Capped'

export interface WarmStartResult {
  trialId: number
  seed: number
  scenario: string
  strategy: WarmStartStrategyType
  strategyParam: number // scale for Linear, cap for Capped
  parentBudget: number
  childBudget: number
  shrunkSize: number
  trueSize: number
  estimatedSize: number
  ciLower: number
  ciUpper: number
  trueInCI: boolean
  ciWidth: number
  relativeError: number
}

export interface WarmStartParams {
  scenario: 'subset' | 'scaled'
  strategy: WarmStartStrategyType
  strategyParam: number
  parentBudget: number
  childBudget: number
}

// Helper to count true size of a small domain
function getTrueSize(arb: fc.Arbitrary<any>, predicate: (x: any) => boolean): number {
  // We know the base domain is integer 0..100 or similar small range
  // Ideally we use a constrained arbitrary that we can enumerate.
  // For this study, we are using integer(0, 100) as base.
  let count = 0
  for (let i = 0; i <= 100; i++) {
    if (arb.canGenerate({ value: i, original: i }) && predicate(i)) {
      count++
    }
  }
  return count
}

function configureStrategy(strategy: WarmStartStrategyType, param: number) {
  switch (strategy) {
    case 'Cold':
      FilteredArbitrary.WARM_START_STRATEGY = () => ({ alpha: 2, beta: 1 })
      break
    case 'Linear':
      FilteredArbitrary.WARM_START_STRATEGY = (pA, pB) => {
        const scale = param
        return {
          alpha: scale > 0 ? pA * scale : 2,
          beta: scale > 0 ? pB * scale : 1
        }
      }
      break
    case 'Capped':
      FilteredArbitrary.WARM_START_STRATEGY = (pA, pB) => {
        const cap = param
        const sum = pA + pB
        // Standardize to weight = cap
        // Maintain ratio
        const weight = Math.min(sum, cap)
        const ratio = pA / sum
        return {
          alpha: Math.max(2, weight * ratio),
          beta: Math.max(1, weight * (1 - ratio))
        }
      }
      break
  }
}

function runTrial(
  params: WarmStartParams,
  trialId: number,
  indexInConfig: number
): WarmStartResult {
  const { scenario, strategy, strategyParam, parentBudget, childBudget } = params
  const seed = getSeed(indexInConfig)
  const generator = mulberry32(seed)

  // 1. Disable Constructor Warm-up for clean experiment
  FilteredArbitrary.ENABLE_CONSTRUCTOR_WARMUP = false

  // 2. Configure Strategy
  configureStrategy(strategy, strategyParam)

  let parentArb: FilteredArbitrary<number>
  let shrinkTarget: number
  let predicate: (x: number) => boolean

  // Define scenarios
  // Base is always 0..100
  if (scenario === 'subset') {
    // Original: 0..100, keep < 50. Pass rate 50%.
    // Shrink target: 25.
    // Shrunk space (Integer shrinks to target-1): 0..24, keep < 50. 
    // True size: 25 (0..24 are all < 50).
    // Child acceptance rate: 100% (Distribution Shift!)
    predicate = (x: number) => x < 50
    parentArb = new FilteredArbitrary(fc.integer(0, 100), predicate)
    shrinkTarget = 25
  } else {
    // Original: 0..100, keep even. Pass rate 50%.
    // Shrink target: 50.
    // Shrunk space: 0..49, keep even.
    // True size: 25 (0, 2, ..., 48).
    // Child acceptance rate: 50% (No Shift)
    predicate = (x: number) => x % 2 === 0
    parentArb = new FilteredArbitrary(fc.integer(0, 100), predicate)
    shrinkTarget = 50
  }

  // 3. Parent Phase (Build Prior)
  for (let i = 0; i < parentBudget; i++) {
    parentArb.pick(generator)
  }

  // 4. Shrink
  // We simulate a shrink by manually invoking shrink on the parent with a constructed pick.
  // We ensure the pick is valid for the parent.
  const pick = { value: shrinkTarget, original: shrinkTarget }
  // This will call FilteredArbitrary.shrink, using our configured strategy
  const shrunkArb = parentArb.shrink(pick) as FilteredArbitrary<number>

  if (shrunkArb === undefined || !shrunkArb.size) {
    throw new Error('Shrunk arbitrary is invalid')
  }

  // 5. Child Phase (Recovery / Evidence Collection)
  for (let i = 0; i < childBudget; i++) {
    shrunkArb.pick(generator)
  }

  // 6. Measure
  const sizeInfo = shrunkArb.size()
  const estimatedSize = sizeInfo.value
  let ciLower = estimatedSize
  let ciUpper = estimatedSize

  if (sizeInfo.type === 'estimated') {
    ciLower = sizeInfo.credibleInterval[0]
    ciUpper = sizeInfo.credibleInterval[1]
  }

  // Calculate True Size via enumeration (robust)
  // The shrunk arbitrary is a FilteredArbitrary wrapping an IntegerArbitrary(0, shrinkTarget-1)
  // We can just iterate 0..shrinkTarget-1 and check predicate
  const trueSize = getTrueSize(shrunkArb, predicate)

  const trueInCI = trueSize >= ciLower && trueSize <= ciUpper
  const ciWidth = ciUpper - ciLower
  const relativeError = trueSize > 0 
    ? Math.abs(estimatedSize - trueSize) / trueSize 
    : Math.abs(estimatedSize - trueSize) // if trueSize is 0, use abs error

  return {
    trialId,
    seed,
    scenario,
    strategy,
    strategyParam,
    parentBudget,
    childBudget,
    shrunkSize: shrinkTarget,
    trueSize,
    estimatedSize,
    ciLower,
    ciUpper,
    trueInCI,
    ciWidth,
    relativeError
  }
}

async function runWarmStartStudy(): Promise<void> {
  const scenarios: WarmStartParams[] = []
  
  // Scenarios
  const scenarioTypes = ['subset', 'scaled'] as const
  
  // Strategies
  // 1. Cold (Baseline)
  // 2. Linear Scale 0.5 (Conservative)
  // 3. Linear Scale 1.0 (Full Transfer)
  // 4. Capped 10 (Limit effective sample size to 10)
  
  // Budgets
  const parentBudgets = [10, 50, 200] // Weak, Medium, Strong Prior
  const childBudgets = [0, 5, 20]     // Immediate, Early, Stabilized

  // Build Params
  for (const s of scenarioTypes) {
    for (const pb of parentBudgets) {
      for (const cb of childBudgets) {
        // Cold
        scenarios.push({ 
          scenario: s, strategy: 'Cold', strategyParam: 0, 
          parentBudget: pb, childBudget: cb 
        })
        // Linear 0.5
        scenarios.push({ 
          scenario: s, strategy: 'Linear', strategyParam: 0.5, 
          parentBudget: pb, childBudget: cb 
        })
        // Linear 1.0
        scenarios.push({ 
          scenario: s, strategy: 'Linear', strategyParam: 1.0, 
          parentBudget: pb, childBudget: cb 
        })
        // Capped 10
        scenarios.push({ 
          scenario: s, strategy: 'Capped', strategyParam: 10, 
          parentBudget: pb, childBudget: cb 
        })
      }
    }
  }

  const runner = new ExperimentRunner<WarmStartParams, WarmStartResult>({
    name: 'Study I: Warm Start Shrinking (Robust)',
    outputPath: path.join(process.cwd(), 'docs/evidence/raw/warm-start-shrinking.csv'),
    csvHeader: [
      'trial_id', 'seed', 'scenario', 'strategy', 'strategy_param',
      'parent_budget', 'child_budget', 'shrunk_size',
      'true_size', 'estimated_size', 'ci_lower', 'ci_upper', 
      'true_in_ci', 'ci_width', 'relative_error'
    ],
    // Smaller sample size since we have many configs (2*3*3*4 = 72 configs)
    // 100 trials per config = 7200 total trials. Fast enough.
    trialsPerConfig: getSampleSize(100, 20),
    resultToRow: (r: WarmStartResult) => [
      r.trialId, r.seed, r.scenario, r.strategy, r.strategyParam,
      r.parentBudget, r.childBudget, r.shrunkSize,
      r.trueSize, r.estimatedSize, r.ciLower, r.ciUpper,
      r.trueInCI, r.ciWidth, r.relativeError.toFixed(4)
    ],
    preRunInfo: () => {
      console.log('Hypothesis: Capped transfer prevents failure under distribution shift while maintaining efficiency.')
      console.log('Configurations: 72 (Scenario x ParentBudget x ChildBudget x Strategy)')
    }
  })

  try {
    await runner.run(scenarios, (p, id, idx) => runTrial(p, id, idx))
  } finally {
    // Reset defaults for safety
    FilteredArbitrary.ENABLE_CONSTRUCTOR_WARMUP = true
    FilteredArbitrary.WARM_START_STRATEGY = undefined
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runWarmStartStudy()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Error:', err)
      process.exit(1)
    })
}

export { runWarmStartStudy }