import {performance} from 'node:perf_hooks'
import {pathToFileURL} from 'node:url'
const fc = await import(process.argv[2] === undefined ? '../dist/index.js' : pathToFileURL(process.argv[2]))
let generated = 0
const range = fc.integer(0, 100_000).map(value => { generated++; return value })
const check = fc.scenario().config(fc.strategy().withExhaustive().withSampleSize(2_000))
  .exists('position', range).exists('unavailable', fc.empty()).then(() => true)
for (let i = 0; i < 50; i++) check.check({seed: i})
generated = 0
let result
const elapsed = []
for (let batch = 0; batch < 7; batch++) {
  const start = performance.now()
  for (let i = 0; i < 150; i++) result = check.check({seed: i})
  elapsed.push(performance.now() - start)
}
console.log(JSON.stringify({outcome: result.outcome, testsRun: result.statistics.testsRun, generated,
  medianMs: elapsed.toSorted((a, b) => a - b)[3]}))
