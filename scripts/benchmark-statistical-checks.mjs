import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {pathToFileURL} from 'node:url'

const legacy = process.argv[2] !== undefined
const fc = await import(legacy ? pathToFileURL(process.argv[2]) : '../dist/index.js')
const outcomes = []
for (const unused of [false, true]) {
  const strategy = fc.strategies.default.withSampleSize(4000).withConfidence(0.95)
  if (legacy) strategy.withNestedExploration()
  const outer = fc.scenario().config(strategy).forall('x', fc.integer(1, 100_000))
  const scenario = (unused ? outer.forall('unused', fc.integer(1, 100_000)) : outer)
    .then(({x}) => x % 100 !== 42)
  let claims = 0
  for (let seed = 1; seed <= 100; seed++) {
    const result = scenario.check({seed})
    if (result.statistics.confidence >= 0.95) claims++
  }
  outcomes.push({unused, claims})
}
console.log(JSON.stringify({falseClaimsOnOnePercentBug: outcomes}))

if (!legacy) {
  const target = fc.scenario().config(fc.strategy().withSampleSize(200)
    .withPassRateThreshold(0.95).withConfidence(0.95).withConfidenceCheckInterval(1))
    .forall('x', fc.integer(0, 9999)).then(({x}) => x % 20 !== 0)
  let boundaryClaims = 0
  for (let seed = 1; seed <= 2000; seed++) {
    const result = target.check({seed})
    if (result.statistics.confidence >= 0.95) {
      assert.equal(result.statistics.testsRun, 59)
      boundaryClaims++
    }
  }

  let falseCoverageMisses = 0
  let falseCoverageMeets = 0
  for (let seed = 1; seed <= 2000; seed++) {
    const scenario = fc.scenario().config(fc.strategy().withSampleSize(100))
      .forall('x', fc.integer(0, 9999)).forall('unused', fc.integer(0, 9999))
      .cover(10, ({x}) => x % 10 === 0, 'boundary')
      .cover(11, ({x}) => x % 10 === 0, 'above-rate')
      .then(() => true).withGenerator(mulberry32, seed)
    try {
      const coverage = scenario.checkCoverage().statistics.coverageResults
      if (coverage[1].status === 'met') falseCoverageMeets++
    } catch (error) {
      if (!String(error).includes('Coverage requirements not satisfied')) throw error
      if (String(error).includes('boundary:')) falseCoverageMisses++
    }
  }
  console.log(JSON.stringify({seeds: 2000, boundaryClaims, falseCoverageMisses, falseCoverageMeets}))
}

const passing = fc.scenario()
  .config(fc.strategies.default.withoutShrinking().withSampleSize(20_000).withConfidence(0.95))
  .forall('x', fc.integer(0, 99999)).forall('y', fc.integer(0, 99999)).then(() => true)
for (let seed = 0; seed < 40; seed++) passing.check({seed})
const times = []
let evaluations = 0
for (let batch = 0; batch < 7; batch++) {
  const start = performance.now()
  for (let seed = 0; seed < 100; seed++) evaluations += passing.check({seed}).statistics.testsRun
  times.push(performance.now() - start)
}
console.log(JSON.stringify({evaluations, medianMs: times.toSorted((a, b) => a - b)[3]}))

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let value = Math.imul(seed ^ (seed >>> 15), seed | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
