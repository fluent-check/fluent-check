import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import * as fc from '../dist/index.js'

const workLimit = Symbol('domain work')
const testLimit = Symbol('predicate evaluations')

// Keep the experiment out of the shipped explorer. A factory must charge each
// unit of work that it does before yielding, including rejected candidates.
function exact(bindings, predicate, {maxTests = Infinity, maxWork = Infinity} = {}) {
  const values = []
  let evaluations = 0
  let work = 0
  let first

  function charge() {
    if (work >= maxWork) throw workLimit
    work++
  }

  function visit(index) {
    const binding = bindings[index]
    if (binding === undefined) {
      if (evaluations >= maxTests) throw testLimit
      evaluations++
      return predicate(values, charge)
    }

    charge()
    for (const value of binding.domain(values, charge)) {
      charge()
      values.push(value)
      let holds
      try {
        holds = visit(index + 1)
      } finally {
        values.pop()
      }
      if (holds === binding.exists) {
        if (index === 0) first = value
        return holds
      }
    }
    return !binding.exists
  }

  try {
    const kind = visit(0) ? 'proven-pass' : 'proven-fail'
    return {kind, evaluations, work, first}
  } catch (error) {
    if (error !== workLimit && error !== testLimit) throw error
    return {kind: 'exhausted', resource: error.description, evaluations, work}
  }
}

function verifyQuantifierOrder() {
  const both = [false, true]
  const second = a => a ? both : [false]
  const third = (a, b) => b ? [true] : a ? [] : both
  let cases = 0
  for (let order = 0; order < 8; order++) {
    const existential = index => (order & (1 << index)) !== 0
    const quantify = (index, options, predicate) => existential(index)
      ? options.some(predicate)
      : options.every(predicate)
    const bindings = [
      {exists: existential(0), domain: () => both},
      {exists: existential(1), domain: ([a]) => second(a)},
      {exists: existential(2), domain: ([a, b]) => third(a, b)}
    ]
    for (let table = 0; table < 256; table++) {
      const predicate = (a, b, c) => (table & (1 << (4 * Number(a) + 2 * Number(b) + Number(c)))) !== 0
      const expected = quantify(0, both, a =>
        quantify(1, second(a), b => quantify(2, third(a, b), c => predicate(a, b, c))))
      assert.equal(exact(bindings, ([a, b, c]) => predicate(a, b, c)).kind, expected ? 'proven-pass' : 'proven-fail')
      cases++
    }
  }

  let closed = false
  function* rejectingDomain(_prefix, charge) {
    try {
      // Every candidate is rejected. A predicate-only budget would never run out.
      for (;;) charge()
    } finally {
      closed = true
    }
  }
  assert.deepEqual(exact([{exists: true, domain: rejectingDomain}], () => true, {maxTests: 1, maxWork: 5}),
    {kind: 'exhausted', resource: 'domain work', evaluations: 0, work: 5})
  assert.equal(closed, true)
  return cases
}

function permutations(slots) {
  if (slots.length === 0) return [[]]
  return slots.flatMap((slot, index) =>
    permutations(slots.toSpliced(index, 1)).map(suffix => [slot, ...suffix]))
}

function* eligibleSchedules(jobs, charge) {
  const schedule = new Array(jobs.length)
  const nextSlot = jobs.map(job => job.release)
  let used = 0
  let index = 0
  while (index >= 0) {
    if (index === jobs.length) {
      yield schedule.slice()
    } else if (nextSlot[index] <= jobs[index].deadline) {
      charge()
      const slot = nextSlot[index]++
      const bit = 1 << slot
      if ((used & bit) !== 0) continue
      schedule[index] = slot
      used |= bit
      index++
      if (index < jobs.length) nextSlot[index] = jobs[index].release
      continue
    }
    index--
    if (index >= 0) used &= ~(1 << schedule[index])
  }
}

function compileSlotMasks(slotCount) {
  // The interval vocabulary for this fixture fits in a single word.
  return Array.from({length: slotCount}, (_, deadline) =>
    Array.from({length: deadline + 1}, (_, release) => (2 << deadline) - (1 << release)))
}

function windowMask(table, {release, deadline}) {
  return table[deadline][release]
}

function* maskedSchedules(table, jobs, charge) {
  const remaining = new Array(jobs.length)
  const schedule = new Array(jobs.length)
  let used = 0
  let index = 0
  if (jobs.length !== 0) remaining[0] = windowMask(table, jobs[0])
  while (index >= 0) {
    if (index === jobs.length) {
      yield schedule.slice()
    } else if (remaining[index] !== 0) {
      charge()
      const bit = remaining[index] & -remaining[index]
      remaining[index] ^= bit
      schedule[index] = 31 - Math.clz32(bit)
      used |= bit
      index++
      if (index < jobs.length) remaining[index] = windowMask(table, jobs[index]) & ~used
      continue
    }
    index--
    if (index >= 0) used &= ~(1 << schedule[index])
  }
}

function hasMatching(table, jobs, charge) {
  const owners = new Array(jobs.length).fill(-1)
  let seen = 0

  function augment(job) {
    let freeChoices = windowMask(table, jobs[job]) & ~seen
    while (freeChoices !== 0) {
      charge()
      const bit = freeChoices & -freeChoices
      seen |= bit
      const slot = 31 - Math.clz32(bit)
      const owner = owners[slot]
      if (owner === -1 || augment(owner)) {
        owners[slot] = job
        return true
      }
      freeChoices &= ~seen
    }
    return false
  }

  for (let job = 0; job < jobs.length; job++) {
    seen = 0
    if (!augment(job)) return false
  }
  return true
}

function hasPrecedenceMatching(table, jobs, before, after, charge) {
  if (before === after) return false
  const first = jobs[before]
  const second = jobs[after]
  const restricted = jobs.slice()
  // Split the slots at a cut between the two jobs, then solve the restricted matching.
  for (let cut = first.release; cut < second.deadline; cut++) {
    charge()
    restricted[before] = {release: first.release, deadline: Math.min(first.deadline, cut)}
    restricted[after] = {release: Math.max(second.release, cut + 1), deadline: second.deadline}
    if (hasMatching(table, restricted, charge)) return true
  }
  return false
}

function fits(jobs, schedule) {
  return jobs.every(({release, deadline}, index) => release <= schedule[index] && schedule[index] <= deadline)
}

function dispatch(jobs, byDeadline) {
  const remaining = jobs.slice()
  for (let slot = 0; slot < jobs.length; slot++) {
    const ready = remaining.filter(job => job.release <= slot && slot <= job.deadline)
    if (ready.length === 0) continue
    const next = byDeadline ? ready.reduce((best, job) => job.deadline < best.deadline ? job : best) : ready[0]
    remaining.splice(remaining.indexOf(next), 1)
  }
  return remaining.length === 0
}

function searchSchedules(workloads, schedules, predicate, budget) {
  const bindings = [
    {exists: false, domain: () => workloads},
    {exists: true, domain: ([jobs], charge) => schedules(jobs, charge)}
  ]
  return exact(bindings, ([jobs, schedule]) => predicate(jobs, schedule), budget)
}

function search(workloads, schedules, dependent, byDeadline, budget) {
  return searchSchedules(workloads, dependent ? eligibleSchedules : () => schedules,
    (jobs, schedule) => (dependent || fits(jobs, schedule)) && dispatch(jobs, byDeadline), budget)
}

function searchExistence(workloads, exists, budget) {
  return exact([{exists: false, domain: () => workloads}],
    ([jobs], charge) => exists(jobs, charge), budget)
}

function searchWithMatching(table, workloads, guard, budget) {
  return searchExistence(workloads, (jobs, charge) => guard(jobs) && hasMatching(table, jobs, charge), budget)
}

const slots = [0, 1, 2]
const schedules = permutations(slots)
const slotMasks = compileSlotMasks(slots.length)
const maskedDomain = (jobs, charge) => maskedSchedules(slotMasks, jobs, charge)
const windows = slots.flatMap(release => slots.filter(deadline => deadline >= release)
  .map(deadline => ({release, deadline})))
const workloads = windows.flatMap(a => windows.flatMap(b => windows.map(c => [a, b, c])))
const feasible = workloads.filter(jobs => {
  const expected = schedules.filter(schedule => fits(jobs, schedule))
  assert.deepEqual([...eligibleSchedules(jobs, () => {})], expected)
  assert.deepEqual([...maskedDomain(jobs, () => {})], expected)
  assert.equal(hasMatching(slotMasks, jobs, () => {}), expected.length !== 0)
  return expected.length > 0
})
assert.equal(feasible.length, 142)
const empty = workloads.find(jobs => !feasible.includes(jobs))
assert.deepEqual(search([empty], schedules, true, true),
  {kind: 'proven-fail', evaluations: 0, work: 5, first: empty})
assert.equal(searchWithMatching(slotMasks, [empty], () => true).kind, 'proven-fail')

const inJobOrder = (_jobs, schedule) => schedule[0] < schedule[1]
let differentFromMatching = 0
let precedenceCases = 0
for (const jobs of workloads) {
  const expected = schedules.some(schedule => fits(jobs, schedule) && inJobOrder(jobs, schedule))
  const result = searchSchedules([jobs], maskedDomain, inJobOrder)
  assert.equal(result.kind, expected ? 'proven-pass' : 'proven-fail')
  if (hasMatching(slotMasks, jobs, () => {}) !== expected) differentFromMatching++
  for (const before of slots) {
    for (const after of slots) {
      const ordered = schedules.some(schedule => fits(jobs, schedule) && schedule[before] < schedule[after])
      assert.equal(hasPrecedenceMatching(slotMasks, jobs, before, after, () => {}), ordered)
      precedenceCases++
    }
  }
}
assert.ok(differentFromMatching > 0)
console.log(JSON.stringify({truthTables: verifyQuantifierOrder(), workloads: workloads.length, feasible: feasible.length}))
console.log(JSON.stringify({scheduleDependentWorkloads: workloads.length, differentFromMatching, precedenceCases}))

const orders = [
  ['forward', feasible],
  ['rotated', [...feasible.slice(71), ...feasible.slice(0, 71)]],
  ['reverse', feasible.toReversed()]
]
for (const [order, domain] of orders) {
  for (const byDeadline of [true, false]) {
    const reference = fc.scenario().config(fc.strategy().withExhaustive())
      .forall('jobs', fc.oneof(domain))
      .exists('schedule', fc.oneof(schedules))
      .then(({jobs, schedule}) => fits(jobs, schedule) && dispatch(jobs, byDeadline))
      .check({seed: 42})
    const fixed = search(domain, schedules, false, byDeadline)
    const dependent = search(domain, schedules, true, byDeadline)
    const masked = searchSchedules(domain, maskedDomain, jobs => dispatch(jobs, byDeadline))
    const matched = searchWithMatching(slotMasks, domain, jobs => dispatch(jobs, byDeadline))
    assert.equal(fixed.kind, reference.outcome)
    assert.equal(fixed.evaluations, reference.statistics.testsRun)
    assert.equal(dependent.kind, reference.outcome)
    assert.deepEqual(fixed.first, reference.example.jobs)
    assert.deepEqual(dependent.first, fixed.first)
    assert.equal(masked.kind, dependent.kind)
    assert.equal(masked.evaluations, dependent.evaluations)
    assert.deepEqual(masked.first, dependent.first)
    assert.equal(matched.kind, fixed.kind)
    assert.deepEqual(matched.first, fixed.first)
    if (dependent.kind === 'proven-fail') {
      const replay = search([dependent.first], schedules, true, byDeadline)
      assert.equal(replay.kind, 'proven-fail')
      assert.deepEqual(replay.first, reference.example.jobs)
    }
    console.log(JSON.stringify({order, policy: byDeadline ? 'deadline' : 'input-order', fixed, dependent, masked, matched}))
  }
}

function profile(run, repetitions, evaluations, kind = 'proven-pass') {
  for (let i = 0; i < 25; i++) run()
  const times = []
  for (let batch = 0; batch < 7; batch++) {
    const start = performance.now()
    for (let i = 0; i < repetitions; i++) {
      const result = run()
      assert.equal(result.kind, kind)
      assert.equal(result.evaluations, evaluations)
    }
    times.push(performance.now() - start)
  }
  return times.toSorted((a, b) => a - b)[3]
}

const predicateBudget = {maxTests: 150, maxWork: 2000}
const predicateLimited = {
  fixed: search(feasible, schedules, false, true, predicateBudget),
  dependent: search(feasible, schedules, true, true, predicateBudget)
}
assert.equal(predicateLimited.fixed.resource, 'predicate evaluations')
assert.equal(predicateLimited.fixed.evaluations, predicateBudget.maxTests)
assert.equal(predicateLimited.dependent.kind, 'proven-pass')

const domainBudget = {maxTests: 1500, maxWork: 900}
const domainLimited = {
  fixed: search(feasible, schedules, false, true, domainBudget),
  dependent: search(feasible, schedules, true, true, domainBudget),
  masked: searchSchedules(feasible, maskedDomain, jobs => dispatch(jobs, true), domainBudget),
  matched: searchWithMatching(slotMasks, feasible, jobs => dispatch(jobs, true), domainBudget)
}
assert.equal(domainLimited.fixed.kind, 'proven-pass')
assert.equal(domainLimited.dependent.resource, 'domain work')
assert.equal(domainLimited.dependent.work, domainBudget.maxWork)
assert.equal(domainLimited.masked.resource, 'domain work')
assert.equal(domainLimited.matched.kind, 'proven-pass')

// The only legal assignment is last in the static permutation order.
const wideSlots = Array.from({length: 8}, (_, i) => i)
const wideMasks = compileSlotMasks(wideSlots.length)
const wideDomain = (jobs, charge) => maskedSchedules(wideMasks, jobs, charge)
const tight = wideSlots.toReversed().map(slot => ({release: slot, deadline: slot}))
const wideSchedules = permutations(wideSlots)
const budget = {maxTests: 108, maxWork: 108}
const wideFixed = search([tight], wideSchedules, false, true)
const wideDependent = search([tight], wideSchedules, true, true)
const limitedFixed = search([tight], wideSchedules, false, true, budget)
const limitedDependent = search([tight], wideSchedules, true, true, budget)
assert.equal(wideFixed.kind, 'proven-pass')
assert.equal(wideFixed.evaluations, 40320)
assert.equal(wideDependent.evaluations, 1)
assert.equal(limitedFixed.resource, 'domain work')
assert.equal(limitedFixed.work, budget.maxWork)
assert.deepEqual(limitedDependent, wideDependent)

// Three late jobs share just two slots, with no singleton windows to detect the conflict.
const impossible = wideSlots.map(i => i < 5 ? {release: 0, deadline: 7} : {release: 6, deadline: 7})
assert.equal(wideSchedules.some(schedule => fits(impossible, schedule)), false)
const impossibleWithMasks = searchSchedules([impossible], wideDomain, () => true, budget)
const impossibleWithMatching = searchWithMatching(wideMasks, [impossible], () => true, budget)
assert.equal(impossibleWithMasks.kind, 'exhausted')
assert.equal(impossibleWithMatching.kind, 'proven-fail')
assert.equal(searchWithMatching(wideMasks, [impossible], () => true, {maxWork: 1}).kind, 'exhausted')
const impossibleFullMasks = searchSchedules([impossible], wideDomain, () => true)
assert.equal(impossibleFullMasks.kind, 'proven-fail')

const reverseOrder = [
  {release: 6, deadline: 7}, {release: 5, deadline: 7}, {release: 6, deadline: 6},
  ...Array.from({length: 5}, () => ({release: 0, deadline: 7}))
]
assert.ok(wideSchedules.some(schedule => fits(reverseOrder, schedule)))
assert.equal(wideSchedules.some(schedule => fits(reverseOrder, schedule) && inJobOrder(reverseOrder, schedule)), false)
const orderedWithMasks = searchSchedules([reverseOrder], wideDomain, inJobOrder, budget)
const orderedFullMasks = searchSchedules([reverseOrder], wideDomain, inJobOrder)
const orderedWithMatching = searchExistence([reverseOrder],
  (jobs, charge) => hasPrecedenceMatching(wideMasks, jobs, 0, 1, charge), budget)
assert.equal(orderedWithMasks.kind, 'exhausted')
assert.equal(orderedFullMasks.kind, 'proven-fail')
assert.equal(orderedWithMatching.kind, 'proven-fail')

console.log(JSON.stringify({predicateBudget, predicateLimited, domainBudget, domainLimited}))
console.log(JSON.stringify({budget, wideFixed, wideDependent, limitedFixed}))
console.log(JSON.stringify({budget, impossibleWithMasks, impossibleFullMasks, impossibleWithMatching}))
console.log(JSON.stringify({budget, orderedWithMasks, orderedFullMasks, orderedWithMatching}))
console.log(JSON.stringify({
  repetitions: {small: 100, wide: 5, refutation: 20},
  smallMs: {
    fixed: profile(() => search(feasible, schedules, false, true), 100, 439),
    dependent: profile(() => search(feasible, schedules, true, true), 100, 142),
    masked: profile(() => searchSchedules(feasible, maskedDomain, jobs => dispatch(jobs, true)), 100, 142),
    matched: profile(() => searchWithMatching(slotMasks, feasible, jobs => dispatch(jobs, true)), 100, 142)
  },
  wideMs: {
    fixed: profile(() => search([tight], wideSchedules, false, true), 5, 40320),
    dependent: profile(() => search([tight], wideSchedules, true, true), 5, 1),
    masked: profile(() => searchSchedules([tight], wideDomain, jobs => dispatch(jobs, true)), 5, 1),
    matched: profile(() => searchWithMatching(wideMasks, [tight], jobs => dispatch(jobs, true)), 5, 1)
  },
  impossibleMs: {
    masked: profile(() => searchSchedules([impossible], wideDomain, () => true), 20, 0, 'proven-fail'),
    matched: profile(() => searchWithMatching(wideMasks, [impossible], () => true), 20, 1, 'proven-fail')
  },
  precedenceMs: {
    masked: profile(() => searchSchedules([reverseOrder], wideDomain, inJobOrder), 20, 120, 'proven-fail'),
    matched: profile(() => searchExistence([reverseOrder],
      (jobs, charge) => hasPrecedenceMatching(wideMasks, jobs, 0, 1, charge)), 20, 1, 'proven-fail')
  }
}))
