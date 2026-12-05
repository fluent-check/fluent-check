import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import * as fc from '../src/index.ts'
import {
  agreesWithTreeOracle, checksOnlyChildren, isSearchTree, locallyOrderedTreeDomain, searchTreeProperty, treeDomain
} from '../examples/fast-check/search-tree.ts'
import {assessTreeCoverage, discoverTreeFailure} from '../examples/fast-check/search-tree-guidance.ts'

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

function coverage() {
  const draws = 1000
  const values = Array.from({length: draws}, (_, index) => index % 100)
  const eligible = x => x % 3 !== 0 && x % 5 !== 0
  const category = x => x % 2 === 0 ? 'even' : 'odd'
  const labels = ['even', 'odd']
  const reference = inputs => ({generated: inputs.length, eligible: inputs.filter(eligible).length,
    evaluated: inputs.filter(x => x % 3 !== 0).length})
  const fluentRun = library => {
    const strategy = library.strategy().withSampleSize(draws).withRandomGenerator(() => {
      let index = 0
      return () => (values[index++] + 0.5) / 100
    })
    const scenario = library.scenario().config(strategy).forall('x', library.integer(0, 99))
      .coverTable('parity', {even: 25, odd: 25}, ({x}) => category(x))
      .when(({x}) => library.pre(x % 3 !== 0))
      .then(({x}) => { library.pre(x % 5 !== 0); return true })
    return seed => scenario.checkCoverage({seed})
  }
  const examples = values.map(x => [x])
  const terminal = 100
  const examplesWithTerminal = [...examples, [terminal]]
  const expectedEligible = reference(values).eligible
  const nativeRun = seed => {
    const byTarget = labels.map(() => ({generated: 0, eligible: 0, evaluated: 0}))
    const property = fast.property(fast.integer({min: 0, max: terminal}), x => {
      if (x === terminal) return true
      const counts = byTarget[x % 2]
      counts.generated++
      fast.pre(x % 3 !== 0)
      counts.evaluated++
      fast.pre(x % 5 !== 0)
      counts.eligible++
      return true
    })
    const result = fast.check(property, {examples: examplesWithTerminal, seed, numRuns: expectedEligible + 1})
    return {runs: result.numRuns - 1, skips: result.numSkips, byTarget}
  }
  const logged = []
  fast.statistics(fast.integer({min: 0, max: 99}), category, {examples, seed: 42, numRuns: draws,
    logger: line => logged.push(line)})

  const native = nativeRun(42)
  const fluent = fluentRun(fc)(42)
  const expected = {totals: reference(values), byTarget: labels.map(label => reference(values.filter(x => category(x) === label)))}
  assert.deepEqual(fluent.statistics.coverageObservations, expected)
  assert.equal(native.runs, expected.totals.eligible)
  assert.equal(native.skips, draws - expected.totals.eligible)
  assert.deepEqual(native.byTarget, expected.byTarget)
  assert.equal(logged.length, 2)
  assert.ok(logged.every(line => line.includes('50.00%')))
  const checks = 40
  const arms = [{label: 'fluent-check', run: fluentRun(fc)}, {label: 'fast-check with manual counts', run: nativeRun}]
  if (baseline !== undefined) arms.unshift({label: 'fluent-check baseline', run: fluentRun(baseline)})
  console.log(JSON.stringify({mode, runtime: process.version, fastCheckVersion: fast.__version,
    checksPerBatch: checks, drawsPerBatch: draws * checks, observations: expected, nativeStatistics: logged,
    timings: measure(arms, checks)}))
}

function monitor() {
  const cap = 256
  const alpha = 0.05
  function reference(inputs, every) {
    const tail = alpha / (2 * Math.ceil(cap / every))
    let hits = 0
    for (const [index, hit] of inputs.entries()) {
      if (hit) hits++
      const trials = index + 1
      if (trials % every !== 0 && trials !== cap) continue
      // Enumerate the Binomial(n, 1/2) mass independently of either library's interval code.
      let mass = 2 ** -trials
      let upper = 0
      let lower = 0
      for (let k = 0; k <= trials; k++) {
        if (k >= hits) upper += mass
        if (k <= hits) lower += mass
        mass *= (trials - k) / (k + 1)
      }
      if (upper <= tail) return {trials, status: 'met'}
      if (lower < tail) return {trials, status: 'missed'}
    }
    return {trials: cap, status: 'inconclusive'}
  }
  const fluentRun = (library, values, every) => {
    const strategy = library.strategy().withSampleSize(cap).withRandomGenerator(() => {
      let i = 0
      return () => values[i++] ? 0.1 : 0.9
    })
    const scenario = library.scenario().config(strategy).forall('x', library.boolean())
      .cover(50, ({x}) => x, 'positive').then(() => true)
    return seed => scenario.checkCoverage({seed, throwOnMiss: false, lookInterval: every})
  }
  const nativeValues = (values, seed) => fast.sample(fast.boolean(), {examples: values, numRuns: cap, seed})
  const alternating = Array.from({length: cap}, (_, index) => index % 2 === 0)
  for (const values of [alternating, Array(cap).fill(false), Array(cap).fill(true)]) {
    const outcome = fluentRun(fc, values, 1)(42)
    const expected = reference(nativeValues(values, 42), 1)
    assert.deepEqual({trials: outcome.statistics.testsRun, status: outcome.statistics.coverageResults[0].status}, expected)
    console.log(JSON.stringify({monitor: expected, plannedLooks: outcome.statistics.coverageInference.plannedLooks,
      perIntervalError: outcome.statistics.coverageInference.perIntervalError}))
  }
  const checks = 40
  const arms = [{label: 'fluent-check fixed', run: fluentRun(fc, alternating)},
    {label: 'fluent-check every draw', run: fluentRun(fc, alternating, 1)},
    {label: 'fast-check samples and exact reference', run: seed => reference(nativeValues(alternating, seed), 1)}]
  if (baseline !== undefined) arms.unshift({label: 'fluent-check monitoring baseline', run: fluentRun(baseline, alternating, 1)})
  console.log(JSON.stringify({mode, runtime: process.version, fastCheckVersion: fast.__version,
    checksPerBatch: checks, drawsPerBatch: cap * checks, timings: measure(arms, checks)}))
}

function guided() {
  const broad = treeDomain()
  const local = locallyOrderedTreeDomain()
  const broadValues = Array.from(broad.enumerate(), ({value}) => value)
  const localValues = Array.from(local.enumerate(), ({value}) => value)
  const nativeBroad = fast.constantFrom(...broadValues)
  const nativeLocal = fast.constantFrom(...localValues)
  const draws = []
  const assessment = assessTreeCoverage(tree => { draws.push(tree); return isSearchTree(tree) })
  const target = assessment.statistics.coverageResults[0]
  assert.equal(target.status, 'missed')
  assert.equal(target.counts.generated, draws.filter(checksOnlyChildren).length)
  const logged = []
  fast.statistics(nativeBroad, tree => checksOnlyChildren(tree) ? 'locally ordered' : 'other', {
    examples: draws, numRuns: draws.length, seed: 42, logger: line => logged.push(line)
  })
  assert.ok(logged.some(line => line.startsWith('locally ordered') &&
    line.endsWith(`${target.observedPercentage.toFixed(2)}%`)))

  const budget = 32
  const focused = 8
  const fluentBroadRun = (classify, seed) => searchTreeProperty(classify, fc.strategy().withSampleSize(budget), broad)
    .check({seed})
  const nativeRun = (domain, classify, numRuns, seed) => {
    const property = fast.property(domain, tree => agreesWithTreeOracle(tree, classify))
    const details = fast.check(property, {numRuns, seed, unbiased: true, endOnFailure: true})
    return {details, property}
  }
  const nativeGuided = (classify, seed) => {
    const first = nativeRun(nativeBroad, classify, budget - focused, seed)
    if (first.details.failed) return {result: first, tests: first.details.numRuns}
    const second = nativeRun(nativeLocal, classify, focused, seed)
    return {result: second, tests: first.details.numRuns + second.details.numRuns}
  }

  const totals = {fluentBroad: {hits: 0, tests: 0}, fluentGuided: {hits: 0, tests: 0},
    fastBroad: {hits: 0, tests: 0}, fastGuided: {hits: 0, tests: 0}}
  for (let seed = 1; seed <= 64; seed++) {
    const broadResult = fluentBroadRun(checksOnlyChildren, seed)
    const guidance = discoverTreeFailure(checksOnlyChildren, assessment, {seed, draws: budget, focusedDraws: focused})
    assert.deepEqual(guidance.budget, {broad: budget - focused, locallyOrdered: focused})
    const result = guidance.focused ?? guidance.broad
    const fluentTests = guidance.broad.statistics.testsRun + (guidance.focused?.statistics.testsRun ?? 0)

    const fastBroad = nativeRun(nativeBroad, checksOnlyChildren, budget, seed).details
    const native = nativeGuided(checksOnlyChildren, seed)
    for (const [type, hit, tests] of [
      ['fluentBroad', broadResult.outcome === 'counterexample', broadResult.statistics.testsRun],
      ['fluentGuided', result.outcome === 'counterexample', fluentTests],
      ['fastBroad', fastBroad.failed, fastBroad.numRuns],
      ['fastGuided', native.result.details.failed, native.tests]
    ]) {
      assert.ok(tests <= budget)
      totals[type].tests += tests
      totals[type].hits += Number(hit)
    }
    if (result.evidence.kind === 'counterexample') {
      assert.deepEqual(searchTreeProperty(checksOnlyChildren).replay(result.evidence).evidence, result.evidence)
    }
    const {details, property} = native.result
    if (details.failed) {
      const replay = fast.check(property, {seed: details.seed, path: details.counterexamplePath, unbiased: true, endOnFailure: true})
      assert.deepEqual(replay.counterexample, details.counterexample)
    }
  }
  const checks = 40
  const arms = [
    {label: 'fluent-check broad', run: seed => fluentBroadRun(isSearchTree, seed)},
    {label: 'fluent-check guided', run: seed => discoverTreeFailure(isSearchTree, assessment, {seed})},
    {label: 'fast-check broad', run: seed => nativeRun(nativeBroad, isSearchTree, budget, seed)},
    {label: 'fast-check guided', run: seed => nativeGuided(isSearchTree, seed)}
  ]
  console.log(JSON.stringify({mode, runtime: process.version, fastCheckVersion: fast.__version,
    assessment: {draws: draws.length, matches: target.counts.generated, status: target.status,
      interval: target.confidenceInterval, nativeStatistics: logged},
    budget, focused, trials: 64, discovery: totals, checksPerBatch: checks, drawsPerBatch: budget * checks,
    timings: measure(arms, checks), assessmentTimings: measure([{label: 'fluent-check broad coverage',
      run: seed => assessTreeCoverage(isSearchTree, {seed})}], 20)}))
}

const workloads = {confidence, coverage, monitor, guided}
assert.ok(Object.hasOwn(workloads, mode), 'Choose confidence, coverage, monitor, or guided')
workloads[mode]()
