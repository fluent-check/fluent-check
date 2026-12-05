import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import {pathToFileURL} from 'node:url'

const [mode, libraryPath, comparisonPath] = process.argv.slice(2)
const fc = await import(libraryPath === undefined ? '../dist/index.js' : pathToFileURL(libraryPath))
const sample = fc.integer(0, 99_999)
const budget = 2000
const ordinary = () => fc.scenario().config(fc.strategy().withSampleSize(budget))

function arrayCheck(library) {
  const input = library.array(library.integer(-2000, 2000).map(x => 2 * x), 20, 80)
  const prop = library.scenario().config(library.strategy().withSampleSize(budget))
    .forall('xs', input).then(({xs}) => xs.length >= 20)
  return seed => prop.check({seed})
}

const workloads = {
  scalar: () => {
    const prop = ordinary().forall('x', sample).then(({x}) => x >= 0)
    return {run: seed => prop.check({seed}), outcome: 'sampled-pass', checks: 700}
  },
  tuples: () => {
    const prop = fc.scenario().config(fc.strategies.default.withoutShrinking().withSampleSize(budget))
      .forall('x', sample).forall('y', sample).forall('z', sample)
      .then(({x, y, z}) => x + y + z >= 0)
    return {run: seed => prop.check({seed}), outcome: 'sampled-pass', checks: 400}
  },
  exact: () => {
    const value = fc.integer(0, 9)
    const prop = fc.scenario().config(fc.strategy().withExhaustive().withSampleSize(1000))
      .forall('a', value).forall('b', value).forall('c', value)
      .then(({a, b, c}) => a + b + c < 30)
    return {run: seed => prop.check({seed}), outcome: 'proven-pass', checks: 900}
  },
  coverage: () => {
    const prop = ordinary().forall('x', sample).forall('y', sample)
      .classify(({x}) => x < 50_000, 'small')
      .cover(30, ({y}) => y < 50_000, 'lower-half')
      .coverTable('halves', {low: 30, high: 30}, ({x}) => x < 50_000 ? 'low' : 'high')
      .then(({x, y}) => x >= 0 && y >= 0)
    return {run: seed => prop.checkCoverage({seed}), outcome: 'sampled-pass', checks: 360}
  },
  events: () => {
    const prop = fc.scenario().config(fc.strategy().withSampleSize(100_000))
      .forall('x', sample).then(({x}) => {
        fc.event('draw')
        fc.event('draw')
        if (x % 2 === 0) fc.event('even')
        return true
      })
    return {run: seed => prop.check({seed}), outcome: 'sampled-pass', checks: 8}
  },
  targets: () => {
    const prop = fc.scenario().config(fc.strategy().withSampleSize(20_000))
      .forall('x', sample).then(({x}) => { fc.target(x, 'value'); return true })
    return {run: seed => prop.check({seed}), outcome: 'sampled-pass', checks: 32}
  },
  arrays: () => {
    return {run: arrayCheck(fc), outcome: 'sampled-pass', checks: 95}
  },
  unions: () => {
    const input = fc.union(
      fc.integer(0, 1024).filter(x => x % 17 === 0).map(x => x + 1),
      fc.integer(1200, 1500).filter(x => x % 2 === 0)
    )
    const prop = ordinary().forall('x', input).then(({x}) => x > 0)
    return {run: seed => prop.check({seed}), outcome: 'sampled-pass', checks: 32}
  },
  shrinking: () => {
    const input = fc.integer(0, 100_000).filter(x => x % 2 === 0)
    const prop = fc.scenario().config(fc.strategies.default.withSampleSize(200))
      .forall('x', input).then(({x}) => x < 102)
    return {run: seed => prop.check({seed}), outcome: 'counterexample', checks: 200}
  }
}

if (mode === 'arrays' && comparisonPath !== undefined) {
  const comparison = await import(pathToFileURL(comparisonPath))
  const arms = [fc, comparison].map(library => ({run: arrayCheck(library), cpuMs: [], wallMs: []}))
  const checks = 60
  for (let seed = 0; seed < 100; seed++) for (const {run} of arms) run(seed)
  for (let batch = 0; batch < 10; batch++) {
    for (const arm of batch % 2 === 0 ? arms : arms.toReversed()) {
      const start = performance.now()
      const cpu = process.cpuUsage()
      let calls = 0
      for (let seed = 0; seed < checks; seed++) calls += arm.run(seed).statistics.testsRun
      const {user, system} = process.cpuUsage(cpu)
      arm.wallMs.push(performance.now() - start)
      arm.cpuMs.push((user + system) / 1000)
      assert.equal(calls, checks * budget)
    }
  }
  const median = times => {
    const sorted = times.toSorted((a, b) => a - b)
    return (sorted[4] + sorted[5]) / 2
  }
  console.log(JSON.stringify({mode, runtime: process.version, checks, paired: arms.map(({cpuMs, wallMs}) => ({
    cpuMs: median(cpuMs), wallMs: median(wallMs)
  }))}))
} else if (mode === 'event-heap') {
  assert.equal(typeof globalThis.gc, 'function', 'Run event-heap with --expose-gc')
  const count = 100_000
  let cases = 0
  let activeHeap = 0
  const prop = fc.scenario().config(fc.strategy().withSampleSize(count)).forall('x', fc.constant(0)).then(() => {
    cases++
    fc.event('all')
    if (cases % 2 === 0) fc.event('even')
    if (cases === count) {
      globalThis.gc()
      activeHeap = process.memoryUsage().heapUsed
    }
    return true
  })
  const measurements = []
  for (let i = 0; i < 9; i++) {
    globalThis.gc()
    const before = process.memoryUsage().heapUsed
    cases = 0
    const result = prop.check({seed: 42})
    assert.deepEqual(result.statistics.events, {all: count, even: count / 2})
    if (i >= 2) measurements.push(activeHeap - before)
  }
  console.log(JSON.stringify({mode, runtime: process.version, medianRetainedBytes: measurements.toSorted((a, b) => a - b)[3],
    measurements}))
} else {
  assert.ok(Object.hasOwn(workloads, mode), `Choose a workload from ${Object.keys(workloads).join(', ')}, event-heap`)
  const {run, outcome, checks} = workloads[mode]()
  for (let seed = 0; seed < Math.min(40, checks); seed++) run(seed)

  const elapsed = []
  const trace = createHash('sha256')
  let calls = 0
  let minimal = 0
  for (let batch = 0; batch < 7; batch++) {
    const start = performance.now()
    const results = []
    for (let seed = 0; seed < checks; seed++) {
      const result = run(seed)
      const stats = result.statistics
      results.push([result.outcome, result.example, stats.testsRun, stats.testsPassed,
        stats.testsDiscarded, stats.events, stats.coverageResults, stats.targets, stats.labels,
        stats.shrinking?.attempts, stats.shrinking?.rounds])
    }
    elapsed.push(performance.now() - start)
    for (const result of results) {
      const [actual, example, testsRun, , , events] = result
      assert.equal(actual, outcome)
      if (mode === 'events') assert.equal(events.draw, 100_000)
      if (mode === 'shrinking') {
        assert.ok(example.x >= 102 && example.x % 2 === 0)
        if (example.x === 102) minimal++
      }
      calls += testsRun
      trace.update(JSON.stringify(result))
    }
  }

  console.log(JSON.stringify({
    mode, runtime: process.version, calls, checks, minimal, trace: trace.digest('hex'),
    medianMs: elapsed.toSorted((a, b) => a - b)[3],
    samplesMs: elapsed
  }))
}
