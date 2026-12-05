import * as fc from '../dist/index.js'
import {performance} from 'node:perf_hooks'

const mode = process.argv[2]
if (mode !== 'nested' && mode !== 'tuple') throw new Error('Pass nested or tuple as the exploration mode')
const nested = mode === 'nested'
// Nested exploration takes nine samples per binding at 1,000 and evaluates 9³ tuples.
const budget = nested ? 1000 : 729
const build = predicate => {
  const strategy = fc.strategy().withSampleSize(budget).defaultStrategy().withoutShrinking()
  if (nested) strategy.withNestedExploration()
  const input = fc.integer(0, 99999)
  return fc.scenario().config(strategy).forall('x', input).forall('y', input).forall('z', input).then(predicate)
}
const pass = build(() => true)
for (let seed = 0; seed < 300; seed++) pass.check({seed})
const timing = []
let evaluations = 0
for (let batch = 0; batch < 7; batch++) {
  const start = performance.now()
  for (let seed = 0; seed < 300; seed++) evaluations += pass.check({seed}).statistics.testsRun
  timing.push(performance.now() - start)
}
const distinct = [new Set(), new Set(), new Set()]
const fullBudget = build(({x, y, z}) => {
  distinct[0].add(x)
  distinct[1].add(y)
  distinct[2].add(z)
  return true
}).check({seed: 42}).statistics.testsRun
const detect = predicate => {
  const scenario = build(predicate)
  let failures = 0
  let evaluations = 0
  for (let seed = 0; seed < 500; seed++) {
    const result = scenario.check({seed})
    failures += Number(result.outcome === 'counterexample')
    evaluations += result.statistics.testsRun
  }
  return {failures, evaluations}
}
console.log(JSON.stringify({mode, fullBudget, distinct: distinct.map(x => x.size),
  single: detect(({x}) => x % 100 !== 37),
  interaction: detect(({x, y, z}) => x % 32 !== (y + 7) % 32 || y % 32 !== (z + 11) % 32),
  medianMs: timing.toSorted((a, b) => a - b)[3], evaluations, timing}))
