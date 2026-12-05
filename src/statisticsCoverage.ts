import type {Scenario} from './Scenario.js'
import type {FluentStatistics, CoverageResult} from './statistics.js'
import {BetaDistribution} from './statistics.js'

export interface VerifyCoverageOptions {
  /** Confidence level for each coverage interval, default 0.95. */
  confidence?: number
}

export interface CoverageVerificationResult {
  coverageResults: CoverageResult[]
  /** Requirements whose intervals are wholly below the target. */
  unsatisfied: string[]
  /** Every requirement has enough evidence to establish its target. */
  allSatisfied: boolean
}

function binomialInterval(hits: number, trials: number, confidence: number): [number, number] {
  const tail = (1 - confidence) / 2
  const lower = hits === 0 ? 0 : hits === trials ? Math.exp(Math.log(tail) / trials)
    : new BetaDistribution(hits, trials - hits + 1).inv(tail)
  const upper = hits === trials ? 1 : hits === 0 ? -Math.expm1(Math.log(tail) / trials)
    : new BetaDistribution(hits + 1, trials - hits).inv(1 - tail)
  return [100 * lower, 100 * upper]
}

/** Compare coverage requirements against a completed fixed-budget sample. */
export function verifyCoverage<Rec extends {} = {}>(
  scenario: Scenario<Rec>,
  statistics: FluentStatistics,
  options: VerifyCoverageOptions = {}
): CoverageVerificationResult {
  const confidence = options.confidence ?? 0.95
  if (!(confidence > 0 && confidence < 1)) {
    throw new Error(`Confidence level must be between 0 and 1, got ${confidence}`)
  }

  const requirements = scenario.nodes.flatMap(node => {
    if (node.type === 'cover') return [{label: node.label, requiredPercentage: node.requiredPercentage}]
    if (node.type === 'coverTable') {
      return Object.entries(node.categories).map(([category, requiredPercentage]) =>
        ({label: `${node.name}.${category}`, requiredPercentage}))
    }
    return []
  })
  const {coverageHits, testsRun} = statistics
  const unsatisfied: string[] = []
  const coverageResults = requirements.map((requirement, index): CoverageResult => {
    const {label, requiredPercentage} = requirement
    const labelCount = statistics.labels !== undefined && Object.hasOwn(statistics.labels, label)
      ? statistics.labels[label] ?? 0
      : 0
    const hits = coverageHits === undefined
      ? Math.min(testsRun, labelCount)
      : coverageHits[index] ?? 0
    const observedPercentage = testsRun > 0 ? 100 * hits / testsRun : 0
    const confidenceInterval: [number, number] = coverageHits !== undefined && testsRun > 0
      ? binomialInterval(hits, testsRun, confidence)
      : [0, 100]
    const [lower, upper] = confidenceInterval
    const status = requiredPercentage <= lower ? 'met' : requiredPercentage > upper ? 'missed' : 'inconclusive'
    if (status === 'missed') {
      unsatisfied.push(`${label}: required ${requiredPercentage}%, observed ${observedPercentage.toFixed(2)}% ` +
        `(CI: [${lower.toFixed(2)}, ${upper.toFixed(2)}])`)
    }
    return {...requirement, observedPercentage, status, satisfied: status === 'met', confidenceInterval, confidence}
  })

  return {coverageResults, unsatisfied, allSatisfied: coverageResults.every(result => result.satisfied)}
}
