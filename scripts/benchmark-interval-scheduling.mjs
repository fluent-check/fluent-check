import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {compilePrecedence, scheduleIntervals} from './interval-scheduling.mjs'
import {compileSlotMasks, hasMatching, hasPrecedenceMatching, permutations} from './scheduling-reference.mjs'

const noCharge = () => {}
const exhausted = Symbol('work limit')

function run(solve, maxWork = Infinity) {
  let work = 0
  const charge = () => {
    if (work >= maxWork) throw exhausted
    work++
  }
  try {
    const answer = solve(charge)
    return {
      kind: answer === undefined || answer === false ? 'proven-fail' : 'proven-pass',
      work,
      ...(Array.isArray(answer) && {witness: answer})
    }
  } catch (error) {
    if (error !== exhausted) throw error
    return {kind: 'exhausted', work}
  }
}

function fits(schedule, jobs) {
  return jobs.every(({release, deadline}, job) => release <= schedule[job] && schedule[job] <= deadline)
}

function respects(schedule, edges) {
  return edges.every(([before, after]) => schedule[before] < schedule[after])
}

function verifyWitness(witness, slotCount, jobs, edges) {
  assert.equal(witness.length, jobs.length)
  assert.equal(new Set(witness).size, jobs.length)
  assert.ok(witness.every(slot => Number.isInteger(slot) && slot >= 0 && slot < slotCount))
  assert.ok(fits(witness, jobs))
  assert.ok(respects(witness, edges))
}

function* workloadProduct(options, count, prefix = []) {
  if (prefix.length === count) {
    yield prefix
    return
  }
  for (const option of options) yield* workloadProduct(options, count, [...prefix, option])
}

function fixture(slotCount, jobCount) {
  const slots = Array.from({length: slotCount}, (_, slot) => slot)
  const windows = slots.flatMap(release => slots.slice(release).map(deadline => ({release, deadline})))
  const assignments = permutations(slots).map(assignment => assignment.slice(0, jobCount))
  return [...workloadProduct(windows, jobCount)].map(jobs => ({
    jobs, candidates: assignments.filter(assignment => fits(assignment, jobs))
  }))
}

function verify(slotCount, jobCount, workloads, graphs) {
  let cases = 0
  let witnesses = 0
  for (const edges of graphs) {
    const plan = compilePrecedence(jobCount, edges, noCharge)
    for (const {jobs, candidates} of workloads) {
      const expected = candidates.some(assignment => respects(assignment, edges))
      const witness = scheduleIntervals(slotCount, jobs, plan, noCharge)
      assert.equal(witness !== undefined, expected, JSON.stringify({jobs, edges}))
      if (witness !== undefined) {
        verifyWitness(witness, slotCount, jobs, edges)
        witnesses++
      }
      cases++
    }
  }
  return {cases, witnesses}
}

function checkBudget(solve, result) {
  assert.ok(result.work > 0)
  assert.deepEqual(run(solve, result.work - 1), {kind: 'exhausted', work: result.work - 1})
  assert.deepEqual(run(solve, result.work), result)
}

function profile(solve, repetitions, expected) {
  for (let i = 0; i < 20; i++) run(solve)
  const times = []
  for (let batch = 0; batch < 7; batch++) {
    const start = performance.now()
    for (let i = 0; i < repetitions; i++) {
      const result = run(solve)
      assert.equal(result.kind, expected.kind)
      assert.equal(result.work, expected.work)
    }
    times.push(performance.now() - start)
  }
  return times.toSorted((a, b) => a - b)[3]
}

const graphEdges = [0, 1, 2].flatMap(before =>
  [0, 1, 2].filter(after => before !== after).map(after => [before, after]))
const graphs = Array.from({length: 1 << graphEdges.length}, (_, mask) =>
  graphEdges.filter((_, bit) => (mask & (1 << bit)) !== 0))
const small = fixture(3, 3)
const largerGraphs = [
  [],
  [[0, 1]],
  [[3, 2], [2, 1], [1, 0]],
  [[0, 1], [0, 2], [1, 3], [2, 3]],
  [[0, 1], [2, 3]],
  [[1, 3], [1, 3], [0, 2]],
  [[0, 1], [1, 2], [2, 0]],
  [[2, 2]]
]
console.log(JSON.stringify({oracle: {
  threeJobs: verify(3, 3, small, graphs),
  spareSlot: verify(4, 3, fixture(4, 3), graphs),
  fourJobs: verify(4, 4, fixture(4, 4), largerGraphs)
}}))

const empty = compilePrecedence(0, [], noCharge)
assert.deepEqual(scheduleIntervals(0, [], empty, noCharge), [])
const boundaryJobs = [{release: 31, deadline: 31}, {release: 0, deadline: 0}]
assert.deepEqual(scheduleIntervals(32, boundaryJobs, compilePrecedence(2, [[1, 0]], noCharge), noCharge), [31, 0])
assert.throws(() => compilePrecedence(33, [], noCharge), RangeError)
assert.throws(() => compilePrecedence(2, [[2, 0]], noCharge), RangeError)

const smallMasks = compileSlotMasks(3)
const smallPlan = compilePrecedence(3, [], noCharge)
const smallFeasible = small.filter(({candidates}) => candidates.length !== 0)
const smallMatching = charge => smallFeasible.every(({jobs}) => hasMatching(smallMasks, jobs, charge))
const smallIntervals = charge =>
  smallFeasible.every(({jobs}) => scheduleIntervals(3, jobs, smallPlan, charge) !== undefined)
const smallBaseline = run(smallMatching)
const smallLowered = run(smallIntervals)
assert.equal(smallBaseline.kind, 'proven-pass')
assert.equal(smallLowered.kind, smallBaseline.kind)
console.log(JSON.stringify({name: 'three-job sweep', workloads: smallFeasible.length, baseline: smallBaseline,
  lowered: smallLowered, repetitions: 100,
  ms: {baseline: profile(smallMatching, 100, smallBaseline), lowered: profile(smallIntervals, 100, smallLowered)}}))

const slotCount = 24
const wideMasks = compileSlotMasks(slotCount)
const dense = Array.from({length: slotCount}, () => ({release: 0, deadline: slotCount - 1}))
const pinned = Array.from({length: slotCount - 2}, (_, slot) => ({release: slot, deadline: slot}))
const late = [dense[0], dense[1], ...pinned]
const reverse = [dense[0], {release: 0, deadline: slotCount - 2}, ...pinned]
const oneEdge = [[0, 1]]
for (const [name, jobs, edges, expected] of [
  ['dense matching', dense, [], true],
  ['last feasible split', late, oneEdge, true],
  ['infeasible precedence', reverse, oneEdge, false]
]) {
  const previous = edges.length === 0
    ? charge => hasMatching(wideMasks, jobs, charge)
    : charge => hasPrecedenceMatching(wideMasks, jobs, 0, 1, charge)
  const plan = compilePrecedence(slotCount, edges, noCharge)
  const prepared = charge => scheduleIntervals(slotCount, jobs, plan, charge)
  const fresh = charge => scheduleIntervals(slotCount, jobs, compilePrecedence(slotCount, edges, charge), charge)
  const baseline = run(previous)
  const lowered = run(prepared)
  const cold = run(fresh)
  assert.equal(baseline.kind, expected ? 'proven-pass' : 'proven-fail')
  assert.equal(lowered.kind, baseline.kind)
  assert.deepEqual(cold.witness, lowered.witness)
  if (lowered.witness !== undefined) verifyWitness(lowered.witness, slotCount, jobs, edges)
  checkBudget(prepared, lowered)
  checkBudget(fresh, cold)
  const maxWork = 128
  const limited = {baseline: run(previous, maxWork), lowered: run(fresh, maxWork)}
  assert.equal(limited.baseline.kind, 'exhausted')
  assert.equal(limited.lowered.kind, baseline.kind)
  console.log(JSON.stringify({name, baseline, lowered, coldWork: cold.work, maxWork, limited, repetitions: 200,
    ms: {baseline: profile(previous, 200, baseline), lowered: profile(prepared, 200, lowered)}}))
}

const chain = dense.slice(1).map((_, after) => [after + 1, after])
const solveChain = charge => scheduleIntervals(slotCount, dense, compilePrecedence(slotCount, chain, charge), charge)
const chained = run(solveChain, 256)
assert.deepEqual(run(solveChain, 1), {kind: 'exhausted', work: 1})
assert.equal(chained.kind, 'proven-pass')
assert.deepEqual(chained.witness, dense.map((_, index) => slotCount - 1 - index))
verifyWitness(chained.witness, slotCount, dense, chain)
checkBudget(solveChain, chained)
console.log(JSON.stringify({name: 'reverse chain', cold: chained, maxWork: 256}))
