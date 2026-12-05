import * as fc from '../src/index'
import {it, describe} from 'mocha'
import {expect} from 'chai'
import {wilsonScoreInterval} from '../src/statistics'
import {coverageDecisionAtLook, verifyCoverage} from '../src/statisticsCoverage.js'
import {
  scenarioWithSampleSize,
  getCoverageResults,
  findCoverageByLabel,
  getLabels
} from './test-utils.js'

describe('Coverage Requirements', () => {
  describe('cover()', () => {
    it('should add coverage requirement to scenario', () => {
      const result = scenarioWithSampleSize(100)
        .forall('x', fc.integer(-50, 50))
        .cover(10, ({x}) => x < 0, 'negative')
        .cover(10, ({x}) => x > 0, 'positive')
        .then(({x}) => Math.abs(x) >= 0)
        .check()

      // With uniform distribution over [-50, 50], expect ~49% negative, ~49% positive, ~2% zero
      const labels = getLabels(result)
      const testsRun = result.statistics.testsRun
      expect(labels['negative']).to.be.greaterThan(testsRun * 0.3) // At least 30%
      expect(labels['positive']).to.be.greaterThan(testsRun * 0.3) // At least 30%
    })

    it('should validate coverage percentage range', () => {
      const testCases = [
        {percentage: -1, shouldThrow: true, description: 'negative value'},
        {percentage: 101, shouldThrow: true, description: 'value above 100'},
        {percentage: 0, shouldThrow: false, description: 'lower boundary'},
        {percentage: 100, shouldThrow: false, description: 'upper boundary'},
        {percentage: 50, shouldThrow: false, description: 'middle value'}
      ]

      for (const {percentage, shouldThrow, description} of testCases) {
        const fn = () => {
          fc.scenario()
            .forall('x', fc.integer())
            .cover(percentage, ({x: _x}) => true, 'test')
            .then(() => true)
        }

        if (shouldThrow) {
          expect(fn, `should throw for ${description} (${percentage})`)
            .to.throw('Coverage percentage must be between 0 and 100')
        } else {
          expect(fn, `should not throw for ${description} (${percentage})`)
            .to.not.throw()
        }
      }
    })
  })

  describe('coverTable()', () => {
    it('should add coverage table to scenario', () => {
      const result = scenarioWithSampleSize(100)
        .forall('xs', fc.array(fc.integer(), 0, 20))
        .coverTable('sizes', {empty: 5, small: 20, large: 20},
          ({xs}) => xs.length === 0 ? 'empty' : xs.length < 10 ? 'small' : 'large')
        .then(({xs}) => xs.length >= 0)
        .check()

      const labels = getLabels(result)
      // All three categories should be tracked
      expect(labels['sizes.empty']).to.be.a('number')
      expect(labels['sizes.large']).to.be.a('number')
      // Sum of categories should equal tests run (each test belongs to exactly one category)
      const total = (labels['sizes.empty'] ?? 0) + (labels['sizes.small'] ?? 0) + (labels['sizes.large'] ?? 0)
      expect(total).to.equal(result.statistics.testsRun)
    })

    it('should validate category percentages', () => {
      expect(() => {
        fc.scenario()
          .forall('xs', fc.array(fc.integer()))
          .coverTable('sizes', {empty: -1, small: 20},
            ({xs}) => xs.length === 0 ? 'empty' : 'small')
          .then(() => true)
      }).to.throw('Coverage percentage for category "empty" must be between 0 and 100')
    })
  })

  describe('checkCoverage()', () => {
    it('tracks generated, eligible, and evaluated cases without reclassifying', () => {
      let classified = 0
      const result = fc.scenario()
        .config(fc.strategy().withSampleSize(4).withRandomGenerator(() => {
          const draws = [0, 0.25, 0.5, 0.75]
          return () => draws.shift() ?? 0
        }))
        .forall('x', fc.integer(0, 3))
        .cover(0, ({x}) => { classified++; return x < 3 }, 'first-three')
        .coverTable('parity', {even: 0, odd: 0}, ({x}) => x % 2 === 0 ? 'even' : 'odd')
        .when(({x}) => fc.pre(x !== 0))
        .then(({x}) => { fc.pre(x !== 1); return true })
        .checkCoverage({seed: 42})

      expect(classified).to.equal(4)
      expect(result.statistics.coverageObservations?.totals).to.deep.equal({generated: 4, eligible: 2, evaluated: 3})
      expect(result.statistics.coverageResults?.map(target => target.counts)).to.deep.equal([
        {generated: 3, eligible: 1, evaluated: 2},
        {generated: 2, eligible: 1, evaluated: 1},
        {generated: 2, eligible: 1, evaluated: 2}
      ])
      expect(fc.FluentReporter.formatStatistics(result.statistics)).to.include('3/4 | 1/2 | 2/3')
      const markdown = fc.FluentReporter.formatStatistics(result.statistics, {format: 'markdown'})
      expect(markdown).to.match(/3\/4\s+\|\s+1\/2\s+\|\s+2\/3/u)
    })

    it('retains generated coverage when all matching tuples are discarded', () => {
      const result = scenarioWithSampleSize(100).forall('x', fc.constant(0)).cover(50, () => true, 'only')
        .when(() => fc.pre(false)).then(() => true).checkCoverage()
      expect(result.outcome).to.equal('exhausted')
      expect(result.statistics.coverageResults?.[0]).to.deep.include({status: 'met', basis: 'independent-sample',
        counts: {generated: 100, eligible: 0, evaluated: 0}})
    })

    it('returns and reports coverage together with replayable failure evidence', () => {
      const scenario = scenarioWithSampleSize(100).forall('x', fc.constant(1))
        .cover(50, () => false, 'absent').then(() => false)
      const reports: fc.FluentStatistics[] = []
      try {
        scenario.checkCoverage({seed: 42, resultReporterFactory: () => ({
          onComplete: result => { reports.push(result.statistics) }
        })})
        throw new Error('Expected a coverage error')
      } catch (error) {
        if (!(error instanceof fc.CoverageError)) throw error
        expect(error.result.evidence).to.deep.equal({kind: 'counterexample', bindings: {x: 1}})
        expect(error.result.seed).to.equal(42)
        expect(error.result.statistics).to.equal(reports[0])
        expect(error.unmet[0]?.status).to.equal('missed')
      }
      const result = scenario.checkCoverage({seed: 42, throwOnMiss: false})
      expect(() => result.assertCoverage()).to.throw(fc.CoverageError)
      if (result.evidence.kind !== 'counterexample') throw new Error('Missing counterexample')
      expect(scenario.replay(result.evidence).evidence).to.deep.equal(result.evidence)
    })

    it('allows callers to distinguish inconclusive certification from a confirmed miss', () => {
      const result = scenarioWithSampleSize(2).forall('x', fc.constant(0))
        .cover(10, () => false, 'absent').then(() => true).checkCoverage()
      expect(() => result.assertCoverage()).to.throw(fc.CoverageError)
      expect(() => result.assertCoverage({allowInconclusive: true})).not.to.throw()
    })

    it('adds coverage evidence to frozen statistics from a custom aggregator', () => {
      const defaultAggregator = new fc.DefaultStatisticsAggregator()
      const result = scenarioWithSampleSize(10).forall('x', fc.constant(1))
        .cover(20, () => true, 'all').then(() => true)
        .checkCoverage({statisticsAggregator: {aggregate: input => Object.freeze(defaultAggregator.aggregate(input))}})
      expect(result.statistics.coverageResults?.[0]?.status).to.equal('met')
    })

    it('should verify coverage requirements and return results', () => {
      const result = scenarioWithSampleSize(2000)
        .forall('x', fc.integer(-100, 100))
        .cover(10, ({x}) => x < 0, 'negative')
        .cover(10, ({x}) => x > 0, 'positive')
        .cover(0.05, ({x}) => x === 0, 'zero')
        .then(({x}) => Math.abs(x) >= 0)
        .checkCoverage()

      const coverageResults = getCoverageResults(result)
      expect(coverageResults.length).to.equal(3)

      // All requirements should be satisfied (we set achievable thresholds)
      for (const coverage of coverageResults) {
        expect(coverage.satisfied).to.be.true
      }

      // Verify negative coverage (~50% expected, requiring only 10%)
      const negative = findCoverageByLabel(coverageResults, 'negative')
      if (negative === undefined) throw new Error('Expected negative coverage to be found')
      expect(negative.observedPercentage).to.be.greaterThan(40)
      expect(negative.observedPercentage).to.be.lessThan(60)
      expect(negative.requiredPercentage).to.equal(10)
      expect(negative.confidenceInterval[0]).to.be.lessThan(negative.observedPercentage)
      expect(negative.confidenceInterval[1]).to.be.greaterThan(negative.observedPercentage)

      // Verify positive coverage (~50% expected, requiring only 10%)
      const positive = findCoverageByLabel(coverageResults, 'positive')
      if (positive === undefined) throw new Error('Expected positive coverage to be found')
      expect(positive.observedPercentage).to.be.greaterThan(40)
      expect(positive.observedPercentage).to.be.lessThan(60)

      // Verify zero coverage (~0.5% expected)
      const zero = findCoverageByLabel(coverageResults, 'zero')
      if (zero === undefined) throw new Error('Expected zero coverage to be found')
      expect(zero.observedPercentage).to.be.lessThan(5) // Should be around 0.5%
    })

    it('should throw error when coverage requirements not satisfied', () => {
      expect(() => {
        scenarioWithSampleSize(100)
          .forall('x', fc.integer(1, 100)) // Only positive numbers
          .cover(50, ({x}) => x < 0, 'negative') // Requires 50% negative, but impossible
          .then(({x}) => x > 0)
          .checkCoverage()
      }).to.throw('Coverage requirements not satisfied')
    })

    it('should use custom confidence level with wider interval', () => {
      // Run with enough samples for reliable results
      const result95 = scenarioWithSampleSize(500)
        .forall('x', fc.integer(-100, 100))
        .cover(10, ({x}) => x < 0, 'negative')
        .then(({x}) => Math.abs(x) >= 0)
        .checkCoverage({confidence: 0.95})

      const result99 = scenarioWithSampleSize(500)
        .forall('x', fc.integer(-100, 100))
        .cover(10, ({x}) => x < 0, 'negative')
        .then(({x}) => Math.abs(x) >= 0)
        .checkCoverage({confidence: 0.99})

      const coverageResults95 = getCoverageResults(result95)
      const coverageResults99 = getCoverageResults(result99)
      const coverage95 = coverageResults95[0]
      const coverage99 = coverageResults99[0]
      if (coverage95 === undefined || coverage99 === undefined) {
        throw new Error('Expected coverage entries')
      }

      expect(coverage95.confidence).to.equal(0.95)
      expect(coverage99.confidence).to.equal(0.99)

      // Higher confidence should produce wider interval
      const width95 = coverage95.confidenceInterval[1] - coverage95.confidenceInterval[0]
      const width99 = coverage99.confidenceInterval[1] - coverage99.confidenceInterval[0]
      expect(width99).to.be.greaterThan(width95)
    })

    it('should handle scenarios without coverage requirements', () => {
      const result = scenarioWithSampleSize(10)
        .forall('x', fc.integer())
        .then(({x}) => x === x)
        .checkCoverage()

      expect(result.statistics.coverageResults).to.be.undefined
    })

    it('should handle zero tests run', () => {
      const result = scenarioWithSampleSize(0)
        .forall('x', fc.integer())
        .cover(10, ({x}) => x >= 0, 'non-negative')
        .then(({x}) => x >= 0)
        .checkCoverage()

      expect(result.statistics.testsRun).to.equal(0)
      const coverageResults = getCoverageResults(result)
      const coverage = coverageResults[0]
      if (coverage === undefined) throw new Error('Expected coverage entry')
      expect(coverage.observedPercentage).to.equal(0)
      expect(coverage.confidenceInterval[0]).to.equal(0)
      expect(coverage.confidenceInterval[1]).to.equal(100)
      expect(coverage.status).to.equal('inconclusive')
      expect(coverage.satisfied).to.be.false
    })
  })

  describe('Wilson score interval', () => {
    it('should return [0, 1] for zero trials', () => {
      const [lower, upper] = wilsonScoreInterval(0, 0)
      expect(lower).to.equal(0)
      expect(upper).to.equal(1)
    })

    it('should handle all successes correctly', () => {
      const [lower, upper] = wilsonScoreInterval(100, 100, 0.95)
      expect(lower).to.be.greaterThan(0.95) // Lower bound should be high
      expect(upper).to.equal(1) // Upper bound clamped to 1
    })

    it('should handle zero successes correctly', () => {
      const [lower, upper] = wilsonScoreInterval(0, 100, 0.95)
      expect(lower).to.be.closeTo(0, 1e-10) // Lower bound clamped to 0
      expect(upper).to.be.lessThan(0.05) // Upper bound should be low
    })

    it('should produce symmetric interval for 50% proportion', () => {
      const [lower, upper] = wilsonScoreInterval(50, 100, 0.95)
      const center = 0.5
      const lowerDiff = center - lower
      const upperDiff = upper - center
      // Should be approximately symmetric (within 1% tolerance)
      expect(Math.abs(lowerDiff - upperDiff)).to.be.lessThan(0.01)
    })

    it('should produce narrower intervals with larger sample sizes', () => {
      const [lower100, upper100] = wilsonScoreInterval(50, 100, 0.95)
      const [lower1000, upper1000] = wilsonScoreInterval(500, 1000, 0.95)

      const width100 = upper100 - lower100
      const width1000 = upper1000 - lower1000

      expect(width1000).to.be.lessThan(width100)
    })

    it('should produce wider intervals with higher confidence', () => {
      const [lower95, upper95] = wilsonScoreInterval(50, 100, 0.95)
      const [lower99, upper99] = wilsonScoreInterval(50, 100, 0.99)

      const width95 = upper95 - lower95
      const width99 = upper99 - lower99

      expect(width99).to.be.greaterThan(width95)
    })
  })

  describe('coverage satisfaction logic', () => {
    it('stops at planned looks and splits error across simultaneous targets', () => {
      const scenario = scenarioWithSampleSize(95).forall('x', fc.constant(true))
        .cover(50, ({x}) => x, 'first').cover(50, ({x}) => x, 'overlap').then(() => true)
      const fixed = scenario.checkCoverage({seed: 42})
      const monitored = scenario.checkCoverage({seed: 42, lookInterval: 10, simultaneous: true})
      expect(fixed.statistics.testsRun).to.equal(95)
      expect(monitored.statistics.testsRun).to.equal(10)
      expect(monitored.outcome).to.equal('sampled-pass')
      expect(monitored.statistics.coverageInference).to.deep.include({method: 'planned-looks',
        plannedLooks: 10, completedLooks: 1, drawLimit: 95, lookInterval: 10, simultaneous: true})
      expect(monitored.statistics.coverageInference?.perIntervalError).to.be.closeTo(0.05 / 20, 1e-15)
      expect(monitored.statistics.coverageResults?.map(target => target.status)).to.deep.equal(['met', 'met'])
      expect(monitored.statistics.coverageResults?.[0]?.intervalConfidence).to.be.closeTo(1 - 0.05 / 20, 1e-15)
      expect(fc.FluentReporter.formatStatistics(monitored.statistics)).to.include('1/10 looks')
    })

    it('includes the final partial look and preserves a counterexample already found at an early miss', () => {
      let value = false
      const alternating = fc.scenario().config(fc.strategy().withSampleSize(23)
        .withRandomGenerator(() => () => { value = !value; return value ? 0.1 : 0.9 }))
        .forall('x', fc.boolean()).cover(50, ({x}) => x, 'half').then(() => true)
        .checkCoverage({lookInterval: 10})
      expect(alternating.statistics.testsRun).to.equal(23)
      expect(alternating.statistics.coverageInference).to.deep.include({plannedLooks: 3, completedLooks: 3})
      expect(alternating.statistics.coverageResults?.[0]?.status).to.equal('inconclusive')

      const failed = scenarioWithSampleSize(95).forall('x', fc.constant(1))
        .cover(20, () => false, 'absent').then(() => false)
        .checkCoverage({lookInterval: 10, throwOnMiss: false})
      expect(failed.statistics.testsRun).to.equal(30)
      expect(failed.statistics.coverageInference?.completedLooks).to.equal(3)
      expect(failed.statistics.coverageResults?.[0]?.status).to.equal('missed')
      expect(failed.evidence).to.deep.equal({kind: 'counterexample', bindings: {x: 1}})
    })

    it('does not certify an incomplete look or nested sampling', () => {
      class FiveDraws extends fc.Arbitrary<number> {
        size() { return {type: 'exact', value: 1} as const }
        pick(generator: () => number) {
          return generator() < 0.5 ? {value: 0, original: 0} : undefined
        }
        canGenerate() { return true }
      }
      const incomplete = fc.scenario().config(fc.strategy().withSampleSize(100)
        .withRandomGenerator(() => { let count = 0; return () => ++count <= 5 ? 0.1 : 0.9 }))
        .forall('x', new FiveDraws()).cover(80, () => true, 'only').then(() => true)
        .checkCoverage({lookInterval: 10})
      expect(incomplete.statistics.coverageInference?.completedLooks).to.equal(0)
      expect(incomplete.statistics.coverageResults?.[0]).to.deep.include({basis: 'descriptive', status: 'inconclusive',
        counts: {generated: 5, eligible: 5, evaluated: 5}})

      const nested = fc.scenario().config(fc.strategy().withSampleSize(100).withNestedExploration())
        .forall('x', fc.constant(0)).cover(50, () => true, 'only').then(() => true)
        .checkCoverage({lookInterval: 10})
      expect(nested.statistics.coverageInference).to.equal(undefined)
      expect(nested.statistics.coverageResults?.[0]?.basis).to.equal('descriptive')
      expect(() => scenarioWithSampleSize(100).checkCoverage({lookInterval: 0})).to.throw(RangeError)
    })

    it('bounds each probability of crossing under the null across all looks by exact enumeration', () => {
      const limit = 40
      const every = 4
      const threshold = 0.3
      const alpha = 0.05
      const levels = limit / every
      const scenario = fc.scenario().forall('x', fc.constant(0)).cover(30, () => true, 'boundary').buildScenario()
      const inference = {method: 'planned-looks', drawLimit: limit, plannedLooks: levels, completedLooks: 0,
        simultaneous: false, perIntervalError: alpha / levels} as const
      let paths = [1]
      let met = 0
      let missed = 0
      for (let trials = 1; trials <= limit; trials++) {
        paths = Array.from({length: trials + 1}, (_, hits) =>
          (paths[hits - 1] ?? 0) * threshold + (paths[hits] ?? 0) * (1 - threshold))
        if (trials % every !== 0) continue
        for (const [hits, probability] of paths.entries()) {
          const result = verifyCoverage(scenario, {testsRun: trials, testsPassed: trials, testsDiscarded: 0,
            executionTimeMs: 0, coverageHits: [hits], coverageInference: inference}).coverageResults[0]
          expect(coverageDecisionAtLook([30], [{generated: hits, eligible: hits, evaluated: hits}],
            trials, inference.perIntervalError)).to.equal(result?.status)
          if (result?.status === 'met') met += probability
          else if (result?.status === 'missed') missed += probability
          else continue
          paths[hits] = 0
        }
      }
      expect(met).to.be.within(0.001, alpha / 2)
      expect(missed).to.be.within(0.001, alpha / 2)
      expect(paths.reduce((sum, p) => sum + p, met + missed)).to.be.closeTo(1, 1e-12)
    })

    it('keeps both interval tails within their error allowance at the binomial boundary', () => {
      const trials = 100
      const rate = 0.1
      const scenario = fc.scenario().forall('x', fc.constant(0))
        .cover(10, () => true, 'boundary').buildScenario()
      const statistics = {testsRun: trials, testsPassed: trials, testsDiscarded: 0, executionTimeMs: 0}
      let probability = (1 - rate) ** trials
      let missed = 0
      let met = 0
      for (let hits = 0; hits <= trials; hits++) {
        const coverage = verifyCoverage(scenario, {...statistics, coverageHits: [hits]}).coverageResults[0]
        if (coverage?.status === 'missed') missed += probability
        if (coverage?.status === 'met') met += probability
        probability *= (trials - hits) * rate / ((hits + 1) * (1 - rate))
      }
      expect(missed).to.be.within(0.015, 0.025)
      expect(met).to.be.within(0.015, 0.025)
    })

    it('should satisfy requirement when observed is clearly above required', () => {
      // 80% observed, 10% required - should easily pass
      const result = scenarioWithSampleSize(100)
        .forall('x', fc.boolean())
        .cover(10, ({x}) => x === true, 'true-values')
        .then(() => true)
        .checkCoverage()

      const coverageResults = getCoverageResults(result)
      const coverage = coverageResults[0]
      if (coverage === undefined) throw new Error('Expected coverage entry')
      expect(coverage.satisfied).to.be.true
      expect(coverage.requiredPercentage).to.equal(10)
      expect(coverage.observedPercentage).to.be.greaterThan(30) // ~50% expected
    })

    it('should fail requirement when observed is clearly below required', () => {
      // Trying to get 90% of values < 10 from range [0, 100] - impossible
      expect(() => {
        scenarioWithSampleSize(200)
          .forall('x', fc.integer(0, 100))
          .cover(90, ({x}) => x < 10, 'small-values')
          .then(() => true)
          .checkCoverage()
      }).to.throw('Coverage requirements not satisfied')
    })

    it('reports an interval crossing the target as inconclusive', () => {
      const result = scenarioWithSampleSize(20)
        .forall('x', fc.constant(1))
        .cover(10, ({x}) => x === 0, 'zero')
        .then(() => true)
        .checkCoverage()

      const coverageResults = getCoverageResults(result)
      const coverage = coverageResults[0]
      if (coverage === undefined) throw new Error('Expected coverage entry')
      expect(coverage.status).to.equal('inconclusive')
      expect(coverage.satisfied).to.be.false
      expect(coverage.confidenceInterval[0]).to.equal(0)
      expect(coverage.confidenceInterval[1]).to.be.closeTo(16.8433, 0.001)
    })
  })

  describe('coverage with classification', () => {
    it('counts coverage declarations independently of labels with the same name', () => {
      const result = scenarioWithSampleSize(20)
        .forall('x', fc.constant(1))
        .coverTable('x', {one: 10}, () => 'one')
        .classify(() => true, 'shared')
        .cover(10, () => false, 'shared')
        .then(() => false)
        .checkCoverage()

      expect(result.outcome).to.equal('counterexample')
      expect(result.statistics.testsRun).to.equal(20)
      expect(getCoverageResults(result).map(({label, observedPercentage, status}) => [label, observedPercentage, status]))
        .to.deep.equal([['x.one', 100, 'met'], ['shared', 0, 'inconclusive']])
    })

    it('should work alongside existing classification methods', () => {
      const result = scenarioWithSampleSize(100)
        .forall('x', fc.integer(-50, 50))
        .classify(({x}) => x < 0, 'negative-classify')
        .cover(10, ({x}) => x < 0, 'negative-cover')
        .then(({x}) => Math.abs(x) >= 0)
        .checkCoverage()

      const labels = getLabels(result)
      expect(labels['negative-classify']).to.exist
      expect(labels['negative-cover']).to.exist
    })
  })
})
