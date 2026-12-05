import assert from 'node:assert/strict'
import * as fc from '../src/index.ts'
import {
  agreesWithTreeOracle, checksOnlyChildren, isSearchTree, maxKey, minKey, searchTreeProperty,
  treeDepth, treeDomain, treeSize
} from '../examples/fast-check/search-tree.ts'
import {compileSlotMasks, hasMatching, permutations} from './scheduling-reference.mjs'

function keys(tree) {
  return tree === null ? [] : [tree.value, ...keys(tree.left), ...keys(tree.right)]
}

function relabel(tree, key) {
  return tree === null ? null : {value: key(tree.value), left: relabel(tree.left, key), right: relabel(tree.right, key)}
}

function normalize(tree) {
  const labels = [...new Set(keys(tree))].sort((a, b) => a - b)
  return relabel(tree, value => minKey + labels.indexOf(value))
}

function mirrorAndNegate(tree) {
  return tree === null ? null : {
    value: tree.value === 0 ? 0 : -tree.value,
    left: mirrorAndNegate(tree.right), right: mirrorAndNegate(tree.left)
  }
}

function shapes(levels) {
  const leaf = {value: 0, left: null, right: null}
  if (levels === 1) return [leaf]
  const children = shapes(levels - 1)
  return [leaf, ...children.flatMap(left => children.map(right => ({value: 0, left, right})))]
}

// A representative uses every rank from 0 to distinct - 1. Abandon a prefix if too few nodes remain.
function* rankVectors(nodes, distinct) {
  const vector = new Array(nodes)
  function* fill(index, unused, missing) {
    if (nodes - index < missing) return
    if (index === nodes) {
      yield vector.slice()
      return
    }
    for (let rank = 0; rank < distinct; rank++) {
      const bit = 1 << rank
      vector[index] = rank
      yield* fill(index + 1, unused & ~bit, missing - Number((unused & bit) !== 0))
    }
  }
  yield* fill(0, (1 << distinct) - 1, distinct)
}

function choose(n, k) {
  let result = 1
  for (let i = 1; i <= k; i++) result = result * (n - i + 1) / i
  return result
}

function analyzeTrees(keyCount) {
  const representatives = []
  let raw = 0
  let represented = 0
  let locallyOrdered = 0
  let failing = 0
  let weightedFailures = 0
  for (const shape of shapes(treeDepth)) {
    const nodes = treeSize(shape)
    raw += keyCount ** nodes
    for (let distinct = 1; distinct <= Math.min(nodes, keyCount); distinct++) {
      const multiplicity = choose(keyCount, distinct)
      for (const vector of rankVectors(nodes, distinct)) {
        let index = 0
        const tree = relabel(shape, () => minKey + vector[index++])
        representatives.push(tree)
        represented += multiplicity
        if (checksOnlyChildren(tree)) locallyOrdered++
        if (!agreesWithTreeOracle(tree, checksOnlyChildren)) {
          failing++
          weightedFailures += multiplicity
        }
      }
    }
  }
  assert.equal(represented, raw)
  assert.equal(new Set(representatives.map(tree => JSON.stringify(tree))).size, representatives.length)
  const exact = fc.strategy().withExhaustive().withSampleSize(representatives.length)
  const domain = fc.oneof(representatives)
  const proof = searchTreeProperty(isSearchTree, exact, domain).check()
  assert.equal(proof.outcome, 'proven-pass')
  assert.equal(proof.statistics.testsRun, representatives.length)
  const mutant = searchTreeProperty(checksOnlyChildren, exact, domain)
  const failure = mutant.check()
  assert.equal(failure.evidence.kind, 'counterexample')
  assert.deepEqual(mutant.replay(failure.evidence).evidence, failure.evidence)
  console.log(JSON.stringify({trees: {keyCount, raw, representatives: representatives.length, locallyOrdered,
    failing, weightedFailures, outcome: proof.outcome, refutedIn: failure.statistics.testsRun}}))
  return representatives
}

const full = Array.from(treeDomain().enumerate(), ({value}) => value)
const representativeTrees = analyzeTrees(maxKey - minKey + 1)
const normalized = new Set()
const distinctMirrorPairs = new Set()
let distinctTrees = 0
for (const tree of full) {
  const representative = normalize(tree)
  normalized.add(JSON.stringify(representative))
  assert.equal(isSearchTree(tree), isSearchTree(representative))
  assert.equal(checksOnlyChildren(tree), checksOnlyChildren(representative))
  assert.equal(agreesWithTreeOracle(tree, checksOnlyChildren), agreesWithTreeOracle(representative, checksOnlyChildren))
  if (new Set(keys(tree)).size === treeSize(tree)) {
    distinctTrees++
    const mirror = mirrorAndNegate(tree)
    assert.equal(isSearchTree(tree), isSearchTree(mirror))
    assert.equal(checksOnlyChildren(tree), checksOnlyChildren(mirror))
    distinctMirrorPairs.add([JSON.stringify(tree), JSON.stringify(mirror)].sort()[0])
  }
}
assert.deepEqual(normalized, new Set(representativeTrees.map(tree => JSON.stringify(tree))))

const duplicateOnLeft = {value: 0, left: {value: 0, left: null, right: null}, right: {value: 1, left: null, right: null}}
assert.equal(isSearchTree(duplicateOnLeft), true)
assert.equal(isSearchTree(mirrorAndNegate(duplicateOnLeft)), false)

const rejectsMaxLeaf = tree => isSearchTree(tree) && !(tree.left === null && tree.value === maxKey)
const literalFailures = trees => trees.filter(tree => !agreesWithTreeOracle(tree, rejectsMaxLeaf)).length
assert.equal(literalFailures(full), 1)
assert.equal(literalFailures(representativeTrees), 0)
console.log(JSON.stringify({controls: {rawLiteralFailures: 1, representativeLiteralFailures: 0,
  distinctTrees, distinctMirrorRepresentatives: distinctMirrorPairs.size, mirrorPreservesDuplicateOnLeft: false}}))
analyzeTrees(7)
analyzeTrees(15)

const slots = [0, 1, 2]
const windows = slots.flatMap(release => slots.filter(deadline => deadline >= release).map(deadline => ({release, deadline})))
const schedules = permutations(slots)
const masks = compileSlotMasks(slots.length)
const fits = (jobs, schedule) => jobs.every(({release, deadline}, job) => release <= schedule[job] && schedule[job] <= deadline)
const compareWindows = (a, b) => a.release - b.release || a.deadline - b.deadline
const canonicalSchedule = (jobs, schedule) => jobs.every((job, index) => jobs.every((other, later) =>
  later <= index || compareWindows(job, other) !== 0 || schedule[index] < schedule[later]))

function normalizeSchedule(jobs, schedule) {
  const result = schedule.slice()
  for (let index = 0; index < jobs.length; index++) {
    for (let later = index + 1; later < jobs.length; later++) {
      if (compareWindows(jobs[index], jobs[later]) === 0 && result[index] > result[later]) {
        [result[index], result[later]] = [result[later], result[index]]
      }
    }
  }
  return result
}

function inputOrderDispatch(jobs) {
  const remaining = jobs.slice()
  for (const slot of slots) {
    const next = remaining.findIndex(({release, deadline}) => release <= slot && slot <= deadline)
    if (next >= 0) remaining.splice(next, 1)
  }
  return remaining.length === 0
}

const workloads = windows.flatMap(a => windows.flatMap(b => windows.map(c => [a, b, c])))
const workloadClasses = new Map()
let feasible = 0
let failingDispatch = 0
let validSchedules = 0
let scheduleRepresentatives = 0
for (const jobs of workloads) {
  const order = slots.toSorted((a, b) => compareWindows(jobs[a], jobs[b]))
  const canonical = order.map(index => jobs[index])
  const legal = schedules.filter(schedule => fits(jobs, schedule))
  const legalRepresentatives = legal.filter(schedule => canonicalSchedule(jobs, schedule))
  const witness = schedules.find(schedule => fits(canonical, schedule))
  assert.equal(witness !== undefined, legal.length > 0)
  assert.equal(hasMatching(masks, jobs, () => {}), legal.length > 0)
  assert.deepEqual(new Set(legal.map(schedule => JSON.stringify(normalizeSchedule(jobs, schedule)))),
    new Set(legalRepresentatives.map(schedule => JSON.stringify(schedule))))
  validSchedules += legal.length
  scheduleRepresentatives += legalRepresentatives.length
  const id = JSON.stringify(canonical)
  const record = workloadClasses.get(id) ?? {feasible: witness !== undefined, faulty: false, canonicalFaulty: false}
  if (witness !== undefined) {
    feasible++
    const restored = new Array(jobs.length)
    order.forEach((job, index) => { restored[job] = witness[index] })
    assert.equal(fits(jobs, restored), true)
    if (!inputOrderDispatch(jobs)) {
      failingDispatch++
      record.faulty = true
    }
    record.canonicalFaulty = !inputOrderDispatch(canonical)
  }
  workloadClasses.set(id, record)
}

const classes = [...workloadClasses.values()]
console.log(JSON.stringify({scheduling: {workloads: workloads.length, workloadClasses: classes.length, feasible,
  feasibleClasses: classes.filter(record => record.feasible).length, validSchedules, scheduleRepresentatives,
  failingDispatch, faultyClasses: classes.filter(record => record.faulty).length,
  faultyCanonicalWorkloads: classes.filter(record => record.canonicalFaulty).length,
  missedFaultyClasses: classes.filter(record => record.faulty && !record.canonicalFaulty).length}}))

function quantifiedInequality(xs, ys) {
  return fc.scenario().config(fc.strategy().withExhaustive().withSampleSize(4))
    .forall('x', fc.oneof(xs))
    .exists('y', fc.oneof(ys))
    .then(({x, y}) => x !== y)
    .check().outcome
}

const bothValues = [0, 1]
const fullInequality = quantifiedInequality(bothValues, bothValues)
const prefixReduced = quantifiedInequality([0], bothValues)
const independentlyReduced = quantifiedInequality([0], [0])
assert.equal(fullInequality, 'proven-pass')
assert.equal(prefixReduced, fullInequality)
assert.equal(independentlyReduced, 'proven-fail')
console.log(JSON.stringify({quantifierControl: {full: fullInequality, prefixReduced, independentlyReduced}}))
