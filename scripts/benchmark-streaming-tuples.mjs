import {performance} from 'node:perf_hooks'
import {pathToFileURL} from 'node:url'

const fc = await import(process.argv[2] === undefined ? '../dist/index.js' : pathToFileURL(process.argv[2]))
for (const {mode, size, cap, passes} of [
  {mode: 'early-failure', size: 5000, passes: false},
  {mode: 'strict-cap', size: 5000, cap: 3, passes: true},
  {mode: 'passing', size: 729, passes: true}
]) {
  let draws = 0
  const strategy = fc.strategies.default.withoutShrinking().withSampleSize(size)
  strategy.withRandomGenerator(seed => {
    let state = seed + 1
    return () => {
      draws++
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 4294967296
    }
  })
  if (cap !== undefined) strategy.withMaxIterations(cap)
  const input = fc.integer(0, 999_999)
  const check = fc.scenario().config(strategy).forall('x', input).forall('y', input).forall('z', input)
    .then(() => passes)
  for (let seed = 0; seed < 30; seed++) check.check({seed})
  draws = 0
  let evaluations = 0
  let outcome
  const elapsed = []
  for (let batch = 0; batch < 7; batch++) {
    const start = performance.now()
    for (let seed = 0; seed < 80; seed++) {
      const result = check.check({seed})
      evaluations += result.statistics.testsRun
      outcome = result.outcome
    }
    elapsed.push(performance.now() - start)
  }
  console.log(JSON.stringify({mode, outcome, draws, evaluations, medianMs: elapsed.toSorted((a, b) => a - b)[3]}))
}
