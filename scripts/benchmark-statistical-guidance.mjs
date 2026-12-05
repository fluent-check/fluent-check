import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import * as fc from '../src/index.ts'

const [mode, comparisonDir, baselinePath] = process.argv.slice(2)
assert.ok(comparisonDir, 'Pass the directory containing node_modules/fast-check')
const fast = createRequire(resolve(comparisonDir, 'package.json'))('fast-check')
const baseline = baselinePath === undefined ? undefined : await import(pathToFileURL(resolve(baselinePath)))

function measure(arms, checks) {
  const timings = arms.map(() => [])
  for (const {run} of arms) for (let seed = 0; seed < 20; seed++) run(seed)
  for (let batch = 0; batch < 7; batch++) {
    const order = arms.map((arm, index) => ({...arm, index}))
    if (batch % 2 === 1) order.reverse()
    for (const {run, index} of order) {
      const start = process.cpuUsage()
      for (let seed = 0; seed < checks; seed++) run(seed)
      const {user, system} = process.cpuUsage(start)
      timings[index].push((user + system) / 1000)
    }
  }
  return arms.map(({label}, index) => ({label, medianCpuMs: timings[index].toSorted((a, b) => a - b)[3]}))
}

function confidence() {
  const threshold = 0.999
  const level = 0.95
  // An independent reference test under the null threshold.
  const enough = n => threshold ** n <= 1 - level
  assert.equal(fc.sampleSizeForConfidence(threshold, level), 2995)

  const fluentRun = (library, budget) => {
    const property = library.scenario().config(library.strategy().withSampleSize(budget)
      .withPassRateThreshold(threshold).withConfidenceCheckInterval(1))
      .forall('x', library.integer(0, 10_000)).then(({x}) => x >= 0)
    return seed => property.checkWithConfidence(level, {seed})
  }
  const nativeProperty = fast.property(fast.integer({min: 0, max: 10_000}), x => x >= 0)
  const nativeRun = (budget, seed) => fast.check(nativeProperty, {numRuns: budget, seed, unbiased: true})
  for (const budget of [1000, 2994, 2995]) {
    const fluent = fluentRun(fc, budget)(42)
    const native = nativeRun(budget, 42)
    assert.equal(native.numRuns, fluent.statistics.testsRun)
    assert.equal(native.failed, false)
    assert.equal(fluent.outcome === 'sampled-pass', enough(native.numRuns))
    const json = JSON.parse(fc.FluentReporter.formatStatistics(fluent.statistics, {format: 'json'}))
    assert.deepEqual(json.confidenceReport, fluent.statistics.confidenceReport)
    console.log(JSON.stringify({budget, fastRuns: native.numRuns, fluentOutcome: fluent.outcome,
      remainingPasses: json.confidenceReport.goals[0].remainingPasses,
      failureRateUpper: json.confidenceReport.failureRateBound.upper}))
  }

  const checks = 40
  const arms = [{label: 'fluent-check', run: fluentRun(fc, 2995)}, {label: 'fast-check', run: seed => nativeRun(2995, seed)}]
  if (baseline !== undefined) arms.unshift({label: 'fluent-check baseline', run: fluentRun(baseline, 2995)})
  console.log(JSON.stringify({mode, runtime: process.version, fastCheckVersion: fast.__version,
    checksPerBatch: checks, drawsPerBatch: checks * 2995, timings: measure(arms, checks)}))
}

assert.equal(mode, 'confidence', 'Choose the confidence workload')
confidence()
