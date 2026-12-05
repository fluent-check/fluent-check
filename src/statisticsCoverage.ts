import type {Scenario} from './Scenario.js'
import type {CoverageCounts, CoverageInference, CoverageResult, FluentStatistics} from './statistics.js'
import {BetaDistribution} from './statistics.js'

export interface VerifyCoverageOptions {
  /** Confidence level for each coverage interval, default 0.95. */
  confidence?: number
  lookInterval?: number
  simultaneous?: boolean
}

export interface CoverageVerificationResult {
  coverageResults: CoverageResult[]
}

function binomialInterval(hits: number, trials: number, error: number): [number, number] {
  const tail = error / 2
  const lower = hits === 0 ? 0 : hits === trials ? Math.exp(Math.log(tail) / trials)
    : new BetaDistribution(hits, trials - hits + 1).inv(tail)
  const upper = hits === trials ? 1 : hits === 0 ? -Math.expm1(Math.log(tail) / trials)
    : 1 - new BetaDistribution(trials - hits, hits + 1).inv(tail)
  return [100 * lower, 100 * upper]
}

export function coverageConfidence(options: VerifyCoverageOptions): number {
  const confidence = options.confidence ?? 0.95
  if (!(confidence > 0 && confidence < 1)) {
    throw new Error(`Confidence level must be between 0 and 1, got ${confidence}`)
  }
  return confidence
}

export function coveragePlan(options: VerifyCoverageOptions, drawLimit: number, targets: number): CoverageInference {
  const {lookInterval, simultaneous = false} = options
  if (lookInterval !== undefined && (!Number.isSafeInteger(drawLimit) || drawLimit < 0)) {
    throw new RangeError('Coverage monitoring requires a non-negative safe integer draw limit')
  }
  const plannedLooks = drawLimit <= 0 ? 0 : lookInterval === undefined ? 1 : Math.ceil(drawLimit / lookInterval)
  const familySize = simultaneous ? Math.max(1, targets) : 1
  return {
    method: lookInterval === undefined ? 'fixed-budget' : 'planned-looks',
    drawLimit, plannedLooks, completedLooks: 0, simultaneous,
    ...(lookInterval !== undefined && {lookInterval}),
    perIntervalError: (1 - coverageConfidence(options)) / (Math.max(1, plannedLooks) * familySize)
  }
}

function coverageStatus(required: number, [lower, upper]: [number, number]): CoverageResult['status'] {
  return required <= lower ? 'met' : required > upper ? 'missed' : 'inconclusive'
}

function combinedDecision(
  thresholds: readonly number[], decide: (threshold: number, index: number) => CoverageResult['status']
): CoverageResult['status'] {
  let allMet = true
  for (const [index, threshold] of thresholds.entries()) {
    const status = decide(threshold, index)
    if (status === 'missed') return 'missed'
    if (status === 'inconclusive') allMet = false
  }
  return allMet ? 'met' : 'inconclusive'
}

export function coverageDecisionAtLook(
  thresholds: readonly number[], counts: readonly CoverageCounts[], trials: number, error: number
): CoverageResult['status'] {
  const tail = error / 2
  const candidate = combinedDecision(thresholds, (threshold, index) => {
    if (threshold === 0) return 'met'
    const hits = counts[index]?.generated ?? 0
    const rate = threshold / 100
    // The two binomial tails can be checked directly at the threshold, without inverting them.
    if (hits > 0 && new BetaDistribution(hits, trials - hits + 1).cdf(rate) <= tail) return 'met'
    if (hits < trials && new BetaDistribution(trials - hits, hits + 1).cdf(1 - rate) < tail) return 'missed'
    return 'inconclusive'
  })
  // Verify a potential stop against the interval used in the final report.
  return candidate === 'inconclusive' ? candidate : combinedDecision(thresholds, (threshold, index) =>
    coverageStatus(threshold, binomialInterval(counts[index]?.generated ?? 0, trials, error)))
}

/** Compare coverage requirements against an independent sample at a planned look. */
export function verifyCoverage<Rec extends {} = {}>(
  scenario: Scenario<Rec>,
  statistics: FluentStatistics,
  options: VerifyCoverageOptions = {}
): CoverageVerificationResult {
  const confidence = coverageConfidence(options)
  const requirements = scenario.nodes.flatMap(node => {
    if (node.type === 'cover') return [{label: node.label, requiredPercentage: node.requiredPercentage}]
    if (node.type === 'coverTable') {
      return Object.entries(node.categories).map(([category, requiredPercentage]) =>
        ({label: `${node.name}.${category}`, requiredPercentage}))
    }
    return []
  })
  const {coverageHits, coverageObservations, coverageInference, testsRun} = statistics
  const intervalError = coverageInference?.perIntervalError ?? 1 - confidence
  const coverageResults = requirements.map((requirement, index): CoverageResult => {
    const {label, requiredPercentage} = requirement
    const counts = coverageObservations?.byTarget[index]
    const labelCount = statistics.labels !== undefined && Object.hasOwn(statistics.labels, label)
      ? statistics.labels[label] ?? 0
      : 0
    const hits = coverageHits === undefined
      ? counts?.generated ?? Math.min(testsRun, labelCount)
      : coverageHits[index] ?? 0
    const observedPercentage = testsRun > 0 ? 100 * hits / testsRun : 0
    const inferred = coverageHits !== undefined && testsRun > 0
    const confidenceInterval: [number, number] = inferred
      ? binomialInterval(hits, testsRun, intervalError)
      : [0, 100]
    const status = coverageStatus(requiredPercentage, confidenceInterval)
    return {...requirement, observedPercentage, status, satisfied: status === 'met', confidenceInterval, confidence,
      basis: inferred ? 'independent-sample' : 'descriptive',
      ...(inferred && {intervalConfidence: 1 - intervalError}),
      ...(counts !== undefined && {counts})}
  })

  return {coverageResults}
}
