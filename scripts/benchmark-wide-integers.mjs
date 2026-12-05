import {performance} from 'node:perf_hooks'
import {pathToFileURL} from 'node:url'

const fc = await import(process.argv[2] === undefined ? '../dist/index.js' : pathToFileURL(process.argv[2]))
for (const [mode, input] of [
  ['small', fc.integer(0, 999_999)],
  ['wide-positive', fc.nat()],
  ['wide-signed', fc.integer()],
  ['wide-even', fc.integer().filter(value => value % 2 === 0)]
]) {
  const strategy = fc.strategy().withSampleSize(5000)
  const scenario = predicate => fc.scenario().config(strategy).forall('x', input).then(predicate)
  const residues = new Set()
  let even = 0
  const probe = scenario(({x}) => {
    residues.add(x & 0x3fffff)
    if (x % 2 === 0) even++
    return true
  }).check({seed: 42})
  const check = scenario(() => true)
  for (let seed = 0; seed < 60; seed++) check.check({seed})
  const elapsed = []
  let evaluations = 0
  for (let batch = 0; batch < 7; batch++) {
    const start = performance.now()
    for (let seed = 0; seed < 100; seed++) evaluations += check.check({seed}).statistics.testsRun
    elapsed.push(performance.now() - start)
  }
  console.log(JSON.stringify({mode, outcome: probe.outcome, even, residues: residues.size, evaluations,
    medianMs: elapsed.toSorted((a, b) => a - b)[3]}))
}
