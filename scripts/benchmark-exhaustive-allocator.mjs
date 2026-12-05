import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {performance} from 'node:perf_hooks'
import {resolve} from 'node:path'
import * as fc from '../dist/index.js'

const instances = [
  {capacity: 2, jobs: [1, 1, 1, 1]},
  {capacity: 3, jobs: [1, 1, 2, 2]},
  {capacity: 3, jobs: [2, 2, 2, 2]},
  {capacity: 4, jobs: [2, 1, 2, 1]},
  {capacity: 5, jobs: [2, 2, 3, 3]},
  {capacity: 6, jobs: [3, 2, 2, 3]},
  {capacity: 7, jobs: [6, 3, 2, 1]},
  {capacity: 9, jobs: [4, 4, 5, 5]}
]
const plans = Array.from({length: 16}, (_, mask) => Array.from({length: 4}, (_, job) => (mask >> job) & 1))
const instance = fc.integer(1 - instances.length, 0).map(index => instances[-index])
const assignment = fc.integer(0, plans.length - 1).map(index => plans[index])

function firstFit({capacity, jobs}) {
  const free = [capacity, capacity]
  for (const job of jobs) {
    const worker = free.findIndex(space => space >= job)
    if (worker < 0) return false
    free[worker] -= job
  }
  return true
}

function assignmentFits({capacity, jobs}, workers) {
  const loads = [0, 0]
  for (const [index, worker] of workers.entries()) loads[worker] += jobs[index]
  return loads.every(load => load <= capacity)
}

function feasibleBySubsetSum({capacity, jobs}) {
  let sums = new Set([0])
  for (const job of jobs) sums = new Set([...sums, ...[...sums].map(sum => sum + job)])
  const total = jobs.reduce((sum, job) => sum + job, 0)
  return [...sums].some(sum => sum <= capacity && total - sum <= capacity)
}

for (const item of instances) {
  assert.equal(plans.some(plan => assignmentFits(item, plan)), feasibleBySubsetSum(item))
}

const budget = 32
const scenario = strategy => fc.scenario().config(strategy).forall('instance', instance).forall('assignment', assignment)
const respectsFeasibility = ({instance, assignment}) => !assignmentFits(instance, assignment) || firstFit(instance)
const strategy = fc.strategies.default.withSampleSize(budget).withExhaustive()
const initial = scenario(strategy.clone().withoutShrinking()).then(respectsFeasibility).check({seed: 42})
let evaluations = 0
const shrunk = scenario(strategy).then(bindings => {
  evaluations++
  return respectsFeasibility(bindings)
}).check({seed: 42})

assert.equal(initial.outcome, 'counterexample')
assert.equal(shrunk.outcome, 'counterexample')
assert.deepEqual(initial.example.instance, instances[7])
assert.deepEqual(shrunk.example.instance, instances[1])
assert.ok(assignmentFits(shrunk.example.instance, shrunk.example.assignment))
assert.equal(firstFit(shrunk.example.instance), false)
console.log(JSON.stringify({
  budget,
  original: initial.example,
  shrunk: shrunk.example,
  discoveryEvaluations: initial.statistics.testsRun,
  shrinkEvaluations: evaluations - shrunk.statistics.testsRun
}))

if (process.argv[2] !== undefined) {
  const require = createRequire(resolve(process.argv[2], 'package.json'))
  const fastCheck = require('fast-check')
  let detected = 0
  let total = 0
  for (let seed = 0; seed < 100; seed++) {
    let evaluations = 0
    const result = fastCheck.check(fastCheck.property(fastCheck.integer({min: 0, max: instances.length - 1}), index => {
      for (const plan of plans) {
        fastCheck.pre(evaluations < budget)
        evaluations++
        if (!respectsFeasibility({instance: instances[index], assignment: plan})) return false
      }
      return true
    }), {seed, numRuns: budget, maxSkipsPerRun: 0, endOnFailure: true})
    assert.ok(evaluations <= budget)
    if (result.counterexample !== null) detected++
    total += evaluations
  }
  console.log(JSON.stringify({fastCheckVersion: fastCheck.__version, seeds: 100, detected, evaluations: total}))
}

for (const mode of ['nested', 'exhaustive']) {
  const profileStrategy = fc.strategies.default.withoutShrinking()
  if (mode === 'exhaustive') profileStrategy.withSampleSize(128).withExhaustive()
  else profileStrategy.withSampleSize(256).withNestedExploration()
  const passing = scenario(profileStrategy).then(() => true)
  for (let seed = 0; seed < 200; seed++) passing.check({seed})
  const batches = []
  let evaluations = 0
  for (let batch = 0; batch < 7; batch++) {
    const start = performance.now()
    for (let seed = 0; seed < 300; seed++) evaluations += passing.check({seed}).statistics.testsRun
    batches.push(performance.now() - start)
  }
  assert.equal(evaluations, 7 * 300 * instances.length * plans.length)
  console.log(JSON.stringify({mode, evaluations, medianMs: batches.toSorted((a, b) => a - b)[3]}))
}
