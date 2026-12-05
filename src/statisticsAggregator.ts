import type {DetailedExplorationStats} from './strategies/Explorer.js'
import type {
  ConfidenceReport, CoverageInference, CoverageObservations, FluentStatistics, ShrinkingStatistics
} from './statistics.js'
import {calculateCredibleInterval} from './statistics.js'

export interface StatisticsAggregationInput {
  testsRun: number
  skipped: number
  testsPassed?: number
  confidence?: number
  confidenceReport?: ConfidenceReport
  coverageHits?: readonly number[]
  coverageObservations?: CoverageObservations
  coverageInference?: CoverageInference
  executionTimeMs: number
  counterexampleFound: boolean
  executionTimeBreakdown: { exploration: number; shrinking: number }
  labels?: Record<string, number>
  detailedStats?: DetailedExplorationStats
  shrinkingStats?: ShrinkingStatistics
  /** Pass rate threshold for confidence calculation (default 0.999) */
  passRateThreshold?: number
}

export interface StatisticsAggregator {
  aggregate(input: StatisticsAggregationInput): FluentStatistics
}

export class DefaultStatisticsAggregator implements StatisticsAggregator {
  aggregate(input: StatisticsAggregationInput): FluentStatistics {
    const {
      testsRun,
      skipped,
      executionTimeMs,
      counterexampleFound,
      executionTimeBreakdown,
      labels,
      detailedStats,
      shrinkingStats
    } = input

    const testsPassed = input.testsPassed ?? testsRun - skipped - Number(counterexampleFound)
    const testsFailed = testsRun - skipped - testsPassed

    const stats: FluentStatistics = {
      testsRun,
      testsPassed,
      testsDiscarded: skipped,
      executionTimeMs,
      executionTimeBreakdown
    }

    if (input.confidence !== undefined && testsRun > skipped) {
      stats.confidence = input.confidence
      stats.credibleInterval = calculateCredibleInterval(testsPassed, testsFailed)
    }
    if (input.confidenceReport !== undefined) stats.confidenceReport = input.confidenceReport
    if (input.coverageHits !== undefined) stats.coverageHits = input.coverageHits
    if (input.coverageObservations !== undefined) stats.coverageObservations = input.coverageObservations
    if (input.coverageInference !== undefined) stats.coverageInference = input.coverageInference

    if (labels !== undefined) {
      stats.labels = labels
      if (testsRun > 0) {
        const labelPercentages: Record<string, number> = {}
        for (const [label, count] of Object.entries(labels)) {
          labelPercentages[label] = (count / testsRun) * 100
        }
        stats.labelPercentages = labelPercentages
      }
    }

    if (detailedStats !== undefined) {
      if (detailedStats.arbitraryStats !== undefined) {
        stats.arbitraryStats = detailedStats.arbitraryStats
      }
      if (detailedStats.events !== undefined) {
        stats.events = detailedStats.events
        if (testsRun > 0) {
          const eventPercentages: Record<string, number> = {}
          for (const [event, count] of Object.entries(detailedStats.events)) {
            eventPercentages[event] = (count / testsRun) * 100
          }
          stats.eventPercentages = eventPercentages
        }
      }
      if (detailedStats.targets !== undefined) {
        stats.targets = detailedStats.targets
      }
    }

    if (shrinkingStats !== undefined) {
      stats.shrinking = shrinkingStats
    }

    return stats
  }
}

