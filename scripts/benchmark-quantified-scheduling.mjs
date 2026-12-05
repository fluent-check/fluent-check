import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {performance} from 'node:perf_hooks'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const [comparisonDir, libraryPath] = process.argv.slice(2)
const fc = await import(libraryPath === undefined ? '../dist/index.js' : pathToFileURL(libraryPath))
const fastCheck = comparisonDir === undefined ? undefined : createRequire(resolve(comparisonDir, 'package.json'))('fast-check')
const slots = [0, 1, 2]
const preparationStarted = performance.now()
const windows = slots.flatMap(release => slots.filter(deadline => deadline >= release).map(deadline => ({release, deadline})))
const workloads = triples(windows)
const schedules = triples(slots)
const permutations = schedules.filter(distinctSlots)
let candidateChecks = 0
const feasible = workloads.filter(jobs => {
  const oracle = hasMatching(jobs)
  assert.equal(schedules.some(schedule => {
    candidateChecks++
    return fits(jobs, schedule)
  }), oracle)
  assert.equal(permutations.some(schedule => fits(jobs, schedule)), oracle)
  return oracle
})
const preparationMs = performance.now() - preparationStarted

function triples(values) {
  return values.flatMap(a => values.flatMap(b => values.map(c => [a, b, c])))
}

function distinctSlots(schedule) {
  return schedule[0] !== schedule[1] && schedule[0] !== schedule[2] && schedule[1] !== schedule[2]
}

function fits(jobs, schedule) {
  return distinctSlots(schedule) &&
    jobs.every(({release, deadline}, job) => release <= schedule[job] && schedule[job] <= deadline)
}

// Hall's condition checks the union of available slots for every subset of jobs.
function hasMatching(jobs) {
  for (let subset = 1; subset < 1 << jobs.length; subset++) {
    const available = new Set()
    let count = 0
    for (const [job, {release, deadline}] of jobs.entries()) {
      if ((subset & (1 << job)) === 0) continue
      count++
      for (let slot = release; slot <= deadline; slot++) available.add(slot)
    }
    if (available.size < count) return false
  }
  return true
}

function dispatch(jobs, byDeadline) {
  let done = 0
  for (const slot of slots) {
    let next = -1
    for (const [job, {release, deadline}] of jobs.entries()) {
      if ((done & (1 << job)) !== 0 || release > slot || deadline < slot) continue
      if (next < 0 || (byDeadline && deadline < jobs[next].deadline)) next = job
    }
    if (next >= 0) done |= 1 << next
  }
  return done === 0b111
}

const accepted = (jobs, schedule, byDeadline) => fits(jobs, schedule) && dispatch(jobs, byDeadline)
const slot = fc.integer(0, 2)
const models = [
  {name: 'product', values: schedules, arbitrary: fc.tuple(slot, slot, slot)},
  {name: 'permutations', values: permutations, arbitrary: fc.oneof(permutations)}
]
const exhaustive = budget => fc.scenario().config(fc.strategy().withExhaustive().withSampleSize(budget))

function fluentScenario(domain, model, byDeadline, budget) {
  return exhaustive(budget)
    .forall('jobs', fc.oneof(domain))
    .exists('schedule', model.arbitrary)
    .then(({jobs, schedule}) => accepted(jobs, schedule, byDeadline))
}

function enumerateSchedules(domain, model, byDeadline, budget) {
  let evaluations = 0
  for (const jobs of domain) {
    let found = false
    for (const schedule of model.values) {
      if (evaluations === budget) return {outcome: 'exhausted', evaluations}
      evaluations++
      if (accepted(jobs, schedule, byDeadline)) {
        found = true
        break
      }
    }
    if (!found) return {outcome: 'proven-fail', evaluations, jobs}
  }
  return {outcome: 'proven-pass', evaluations}
}

function checkFluent(scenario, seed) {
  const check = scenario.check({seed})
  const {jobs} = check.example
  return {outcome: check.outcome, evaluations: check.statistics.testsRun, ...(jobs !== undefined && {jobs})}
}

function sampleWorkloads(domain, model, byDeadline, budget, seed) {
  let evaluations = 0
  const result = fastCheck.check(fastCheck.property(fastCheck.integer({min: 0, max: domain.length - 1}), index => {
    const jobs = domain[index]
    for (const schedule of model.values) {
      fastCheck.pre(evaluations < budget)
      evaluations++
      if (accepted(jobs, schedule, byDeadline)) return true
    }
    return false
  }), {seed, numRuns: budget, maxSkipsPerRun: 0, endOnFailure: true})
  const jobs = result.counterexample === null ? undefined : domain[result.counterexample[0]]
  assert.ok(evaluations <= budget)
  return {evaluations, ...(jobs !== undefined && {jobs})}
}

const smallBudget = 108
const middle = Math.floor(feasible.length / 2)
const orders = [
  ['forward', feasible],
  ['rotated', [...feasible.slice(middle), ...feasible.slice(0, middle)]],
  ['reverse', feasible.toReversed()]
]
const flawed = feasible.filter(jobs => !dispatch(jobs, false)).length
console.log(JSON.stringify({
  preparation: {workloads: workloads.length, feasible: feasible.length, flawed, schedules: schedules.length,
    permutations: permutations.length, candidateChecks, ms: preparationMs}
}))

function compare(model, order, domain) {
  const fullBudget = feasible.length * model.values.length
  for (const [policy, byDeadline] of [['deadline', true], ['input-order', false]]) {
    for (const budget of [smallBudget, fullBudget]) {
      const reference = enumerateSchedules(domain, model, byDeadline, budget)
      const scenario = fluentScenario(domain, model, byDeadline, budget)
      const result = checkFluent(scenario, 42)
      assert.deepEqual(result, reference)
      if (budget === fullBudget) assert.equal(result.outcome, byDeadline ? 'proven-pass' : 'proven-fail')
      let witness
      let witnessEvaluations = 0
      if (result.outcome === 'proven-fail') {
        assert.deepEqual(checkFluent(scenario, 42), result)
        const replay = exhaustive(model.values.length).exists('schedule', model.arbitrary)
          .then(({schedule}) => fits(result.jobs, schedule)).check({seed: 42})
        assert.equal(replay.outcome, 'witness')
        assert.equal(fits(result.jobs, replay.example.schedule), true)
        assert.equal(dispatch(result.jobs, false), false)
        witness = replay.example.schedule
        witnessEvaluations = replay.statistics.testsRun
      }
      let sampled
      if (fastCheck !== undefined && budget === smallBudget) {
        let evaluations = 0
        let refutations = 0
        for (let seed = 0; seed < 100; seed++) {
          const candidate = sampleWorkloads(domain, model, byDeadline, budget, seed)
          evaluations += candidate.evaluations
          if (candidate.jobs !== undefined) {
            assert.equal(hasMatching(candidate.jobs), true)
            assert.equal(dispatch(candidate.jobs, byDeadline), false)
            assert.deepEqual(sampleWorkloads(domain, model, byDeadline, budget, seed), candidate)
            refutations++
          }
        }
        sampled = {version: fastCheck.__version, seeds: 100, evaluations, refutations}
      }
      console.log(JSON.stringify({
        model: model.name, order, policy, budget, ...result, witness, witnessEvaluations, shrinkEvaluations: 0, sampled
      }))
    }
  }
}

function profile(model, mode, run) {
  for (let i = 0; i < 50; i++) run()
  const batches = []
  let evaluations = 0
  for (let batch = 0; batch < 7; batch++) {
    const start = performance.now()
    for (let i = 0; i < 100; i++) evaluations += run()
    batches.push(performance.now() - start)
  }
  console.log(JSON.stringify({model: model.name, mode, evaluations, medianMs: batches.toSorted((a, b) => a - b)[3]}))
}

for (const model of models) {
  for (const [order, domain] of orders) compare(model, order, domain)
  const fullBudget = feasible.length * model.values.length
  const passing = fluentScenario(feasible, model, true, fullBudget)
  profile(model, 'exact', () => checkFluent(passing, 42).evaluations)
  profile(model, 'reference', () => enumerateSchedules(feasible, model, true, fullBudget).evaluations)
}
