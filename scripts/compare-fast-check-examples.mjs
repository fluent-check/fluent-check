import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import * as fluent from '../src/index.ts'
import {
  agreesWithTreeOracle, checksOnlyChildren, isSearchTree, locallyOrderedTreeDomain, maxKey, minKey,
  searchTreeProperty, treeDomain, treeSize
} from '../examples/fast-check/search-tree.ts'
import {
  canPlayAction, checkPlayerTrace, initialPlaylists, maxCommands, maxPosition, musicPlayerProperty,
  playAction, playerSession, trackNames
} from '../examples/fast-check/music-player.ts'
import {
  autocompleteCase, autocompleteProperty, checkCompletionOrder, completionOrders, queries, suggestionsFor
} from '../examples/fast-check/autocomplete.ts'

const seedCount = 64
const maxTests = 32
const sampleOptions = {numRuns: maxTests, unbiased: true}
const comparisonDir = process.argv[2]
if (comparisonDir === undefined) throw new Error('Pass the directory containing node_modules/fast-check')
const fast = createRequire(resolve(comparisonDir, 'package.json'))('fast-check')

function exactStrategy(budget) {
  return fluent.strategy().withExhaustive().withSampleSize(budget)
}

function counterexample(property, result) {
  const evidence = result.evidence
  assert.equal(evidence.kind, 'counterexample')
  assert.deepEqual(property.replay(evidence).evidence, evidence)
  return evidence.bindings
}

const broadTrees = treeDomain()
const treePicks = Array.from(broadTrees.enumerate())
const trees = treePicks.map(pick => pick.value)
assert.equal(trees.length, 2703)
assert.equal(new Set(trees.map(tree => JSON.stringify(tree))).size, trees.length)
const treeStrategy = exactStrategy(trees.length)
const treeCheck = searchTreeProperty(checksOnlyChildren, treeStrategy)
const treeProof = searchTreeProperty(isSearchTree, treeStrategy).check({seed: 42})
assert.equal(treeProof.outcome, 'proven-pass')
assert.equal(treeProof.statistics.testsRun, trees.length)
const treeFailure = treeCheck.check({seed: 42})
const firstTree = counterexample(treeCheck, treeFailure).tree
const failingTrees = treePicks.filter(({value}) => !agreesWithTreeOracle(value, checksOnlyChildren))
assert.equal(failingTrees.length, 12)

const locallyOrdered = locallyOrderedTreeDomain()
const localTrees = Array.from(locallyOrdered.enumerate(), ({value}) => JSON.stringify(value))
assert.equal(localTrees.length, 21)
assert.deepEqual(new Set(localTrees), new Set(trees.filter(checksOnlyChildren).map(tree => JSON.stringify(tree))))
const localStrategy = exactStrategy(localTrees.length)
const localProof = searchTreeProperty(isSearchTree, localStrategy, locallyOrdered).check({seed: 42})
assert.equal(localProof.outcome, 'proven-pass')
assert.equal(localProof.statistics.testsRun, localTrees.length)
const localCheck = searchTreeProperty(checksOnlyChildren, localStrategy, locallyOrdered)
const localFailure = localCheck.check({seed: 42})
assert.equal(treeSize(counterexample(localCheck, localFailure).tree), 5)

const raceStrategy = exactStrategy(completionOrders.length)
const raceCheck = autocompleteProperty(true, raceStrategy)
const raceProof = autocompleteProperty(false, raceStrategy).check({seed: 42})
assert.equal(raceProof.outcome, 'proven-pass')
assert.equal(raceProof.statistics.testsRun, completionOrders.length)
const raceFailure = raceCheck.check({seed: 42})
const firstOrder = counterexample(raceCheck, raceFailure).order
const failingOrders = completionOrders.filter(order => !checkCompletionOrder(order, true))
assert.equal(failingOrders.length, 4)

console.log(JSON.stringify({
  verifiedFluentCheck: {
    searchTree: {domain: trees.length, proof: treeProof.outcome,
      failingTrees: failingTrees.length, refutedIn: treeFailure.statistics.testsRun, firstTree,
      locallyOrdered: {domain: localTrees.length, proof: localProof.outcome, refutedIn: localFailure.statistics.testsRun}},
    autocomplete: {domain: completionOrders.length, proof: raceProof.outcome, failingOrders, firstOrder}
  }
}))

console.log(JSON.stringify({fastCheckVersion: fast.__version, seedCount, maxTests}))

const nativeTree = fast.letrec(tie => ({
  leaf: fast.record({value: fast.integer({min: minKey, max: maxKey}), left: fast.constant(null), right: fast.constant(null)}),
  branch: fast.oneof(tie('leaf'), fast.record({
    value: fast.integer({min: minKey, max: maxKey}), left: tie('leaf'), right: tie('leaf')
  })),
  root: fast.oneof(tie('leaf'), fast.record({
    value: fast.integer({min: minKey, max: maxKey}), left: tie('branch'), right: tie('branch')
  }))
})).root

function nativeSearchTree(mutated) {
  return fast.property(nativeTree, tree => agreesWithTreeOracle(tree, mutated ? checksOnlyChildren : isSearchTree))
}

const fixedExamples = {examples: trees.map(tree => [tree]), numRuns: trees.length, endOnFailure: true, seed: 42}
const fixedProof = fast.check(nativeSearchTree(false), fixedExamples)
assert.equal(fixedProof.failed, false)
assert.equal(fixedProof.numRuns, trees.length)
const fixedFailure = fast.check(nativeSearchTree(true), fixedExamples)
assert.equal(fixedFailure.numRuns, treeFailure.statistics.testsRun)
assert.deepEqual(fixedFailure.counterexample, [firstTree])

function nativeCommand(action) {
  return {
    check: model => canPlayAction(model, action),
    run(model, runState) {
      runState.executed.push(action)
      assert.ok(playAction(model, runState.player, action))
    },
    toString: () => action.kind === 'insert' ? `insert(${action.name},${action.position})` : action.kind
  }
}

function nativeTrace(initial, commands, mutated) {
  const {model, real} = playerSession(initial, mutated)
  const runState = {player: real, executed: []}
  try {
    fast.modelRun(() => ({model, real: runState}), commands)
    return {passed: true, executed: runState.executed}
  } catch (error) {
    if (!(error instanceof assert.AssertionError)) throw error
    return {passed: false, executed: runState.executed}
  }
}

const plainActions = ['play', 'pause', 'next'].map(kind => ({kind}))
const commandArbitraries = [
  ...plainActions.map(action => fast.constant(nativeCommand(action))),
  fast.record({name: fast.constantFrom(...trackNames), position: fast.integer({min: 0, max: maxPosition})})
    .map(details => nativeCommand({kind: 'insert', ...details}))
]

function nativePlayer(mutated, replayPath, observer = () => {}) {
  return fast.property(
    fast.constantFrom(...initialPlaylists),
    fast.commands(commandArbitraries, {maxCommands, replayPath}),
    (initial, commands) => {
      const trace = nativeTrace(initial, commands, mutated)
      observer(trace)
      return trace.passed
    }
  )
}

const shortActions = [
  ...plainActions,
  {kind: 'insert', name: 'a', position: 0},
  {kind: 'insert', name: 'b', position: 0},
  {kind: 'insert', name: 'c', position: 0},
  {kind: 'insert', name: 'c', position: maxPosition}
]
const traces = [[]]
let frontier = [[]]
for (let length = 1; length <= 3; length++) {
  frontier = frontier.flatMap(prefix => shortActions.map(action => [...prefix, action]))
  traces.push(...frontier)
}
let traceCases = 0
let traceFailures = 0
let firstPlayerFailure
for (const mutated of [false, true]) {
  for (const initial of initialPlaylists) {
    for (const actions of traces) {
      const port = checkPlayerTrace(playerSession(initial, mutated), actions)
      const upstreamStyle = nativeTrace(initial, actions.map(nativeCommand), mutated)
      assert.deepEqual(port, upstreamStyle)
      if (!mutated) assert.equal(port.passed, true)
      if (!port.passed) {
        traceFailures++
        firstPlayerFailure ??= {initial, actions}
      }
      traceCases++
    }
  }
}

const action = fluent.oneof(shortActions)
const boundedTraces = fluent.union(
  fluent.tuple(), fluent.tuple(action), fluent.tuple(action, action), fluent.tuple(action, action, action)
)
const boundedPlayerCount = initialPlaylists.length * traces.length
const playerStrategy = exactStrategy(boundedPlayerCount)
const playerProof = musicPlayerProperty(false, playerStrategy, boundedTraces).check({seed: 42})
assert.equal(playerProof.outcome, 'proven-pass')
assert.equal(playerProof.statistics.testsRun, boundedPlayerCount)
const boundedPlayer = musicPlayerProperty(true, playerStrategy, boundedTraces)
const boundedPlayerFailure = boundedPlayer.check({seed: 42})
assert.deepEqual(counterexample(boundedPlayer, boundedPlayerFailure), firstPlayerFailure)

async function scheduledCase(scheduler, mutated) {
  const example = autocompleteCase(mutated)
  const search = scheduler.scheduleFunction(query => Promise.resolve(suggestionsFor(query)))
  const pending = queries.map((query, index) => search(query).then(matches => example.complete(index, matches)))
  await scheduler.waitIdle()
  await Promise.all(pending)
  return example.result()
}

function nativeAutocomplete(mutated, observer = () => {}) {
  return fast.asyncProperty(fast.scheduler(), async scheduler => {
    const result = await scheduledCase(scheduler, mutated)
    observer(result)
    return result.passed
  })
}

for (const mutated of [false, true]) {
  for (const order of completionOrders) {
    const scheduled = await scheduledCase(fast.schedulerFor(order.map(id => id + 1)), mutated)
    assert.deepEqual(scheduled, {passed: checkCompletionOrder(order, mutated), order})
  }
}
console.log(JSON.stringify({
  matchedInputs: {trees: trees.length, traceCases, traceFailures, completionCases: 2 * completionOrders.length},
  boundedPlayer: {proof: playerProof.outcome, traces: boundedPlayerCount,
    refutedIn: boundedPlayerFailure.statistics.testsRun, firstPlayerFailure}
}))

function fluentRun(makeProperty, mutated, seed, shrink = false) {
  const strategy = fluent.strategy().withSampleSize(maxTests)
  if (shrink) strategy.withShrinking(200)
  const property = makeProperty(mutated, strategy)
  const result = property.check({seed})
  assert.ok(['sampled-pass', 'counterexample'].includes(result.outcome))
  return {property, result, failed: result.outcome === 'counterexample', evaluations: result.statistics.testsRun}
}

async function nativeRun(makeProperty, mutated, seed) {
  const result = await fast.check(makeProperty(mutated), {...sampleOptions, seed, endOnFailure: true})
  assert.equal(result.interrupted, false)
  return {failed: result.failed, evaluations: result.numRuns}
}

async function discovery(name, fluentProperty, nativeProperty, extraFluentProperty) {
  const trials = {
    fluent: (mutated, seed) => fluentRun(fluentProperty, mutated, seed),
    fast: (mutated, seed) => nativeRun(nativeProperty, mutated, seed)
  }
  if (extraFluentProperty !== undefined) {
    trials.fluentBroad = (mutated, seed) => fluentRun(extraFluentProperty, mutated, seed)
  }
  const summary = {}
  const seeds = {}
  for (const [library, run] of Object.entries(trials)) {
    const record = {hits: 0, evaluations: 0, firstFailureSeed: undefined}
    for (let seed = 1; seed <= seedCount; seed++) {
      assert.equal((await run(false, seed)).failed, false)
      const result = await run(true, seed)
      assert.ok(result.evaluations <= maxTests)
      record.evaluations += result.evaluations
      if (result.failed) {
        record.hits++
        record.firstFailureSeed ??= seed
      }
    }
    assert.notEqual(record.firstFailureSeed, undefined)
    summary[library] = record
    seeds[library] = record.firstFailureSeed
  }
  console.log(JSON.stringify({example: name, discovery: summary}))
  return seeds
}

const treeProperty = (mutated, strategy, domain) =>
  searchTreeProperty(mutated ? checksOnlyChildren : isSearchTree, strategy, domain)
const broadTreeProperty = (mutated, strategy) => treeProperty(mutated, strategy, broadTrees)
const treeSeeds = await discovery('search tree', treeProperty, nativeSearchTree, broadTreeProperty)
const playerSeeds = await discovery('music player', musicPlayerProperty, nativePlayer)
const raceSeeds = await discovery('autocomplete', autocompleteProperty, nativeAutocomplete)

class FixedTreeStart extends fluent.Arbitrary {
  constructor(initial) { super(); this.initial = initial }
  size() { return broadTrees.size() }
  pick() { return this.initial }
  shrink(pick) { return broadTrees.shrink(pick) }
  canGenerate(pick) { return broadTrees.canGenerate(pick) }
}

let corpusShrinkCalls = 0
for (const initial of failingTrees) {
  let calls = 0
  const classify = tree => { calls++; return checksOnlyChildren(tree) }
  const strategy = fluent.strategy().withSampleSize(1).withShrinking(200)
  const property = searchTreeProperty(classify, strategy, new FixedTreeStart(initial))
  const result = property.check({seed: 9})
  corpusShrinkCalls += calls - result.statistics.testsRun
  assert.equal(treeSize(counterexample(property, result).tree), 5)
}

let broadCalls = 0
const observedBroadTree = (_mutated, strategy) => searchTreeProperty(tree => {
  broadCalls++
  return checksOnlyChildren(tree)
}, strategy, broadTrees)
const broadTreeShrink = fluentRun(observedBroadTree, true, treeSeeds.fluentBroad, true)
const broadShrinkCalls = broadCalls - broadTreeShrink.result.statistics.testsRun
const shrunkBroadTree = counterexample(broadTreeShrink.property, broadTreeShrink.result).tree
const broadStart = fluentRun(broadTreeProperty, true, treeSeeds.fluentBroad)
const startingBroadTree = counterexample(broadStart.property, broadStart.result).tree
const fluentTreeShrink = fluentRun(treeProperty, true, treeSeeds.fluent, true)
const nativeTreeShrink = fast.check(nativeSearchTree(true), {...sampleOptions, seed: treeSeeds.fast})
const shrunkTree = counterexample(fluentTreeShrink.property, fluentTreeShrink.result).tree
assert.equal(nativeTreeShrink.failed, true)
const nativeTreeReplay = fast.check(nativeSearchTree(true), {
  ...sampleOptions, seed: nativeTreeShrink.seed, path: nativeTreeShrink.counterexamplePath, endOnFailure: true
})
assert.equal(nativeTreeReplay.failed, true)
assert.deepEqual(nativeTreeReplay.counterexample, nativeTreeShrink.counterexample)

const fluentPlayerShrink = fluentRun(musicPlayerProperty, true, playerSeeds.fluent, true)
const nativePlayerShrink = fast.check(nativePlayer(true), {...sampleOptions, seed: playerSeeds.fast})
const fluentTrace = counterexample(fluentPlayerShrink.property, fluentPlayerShrink.result)
assert.equal(nativePlayerShrink.failed, true)
const [nativeInitial, nativeCommands] = nativePlayerShrink.counterexample
const replayPath = /replayPath="([^"]*)"/u.exec(String(nativeCommands))?.[1]
assert.notEqual(replayPath, undefined)
let replayed
const nativeReplay = fast.check(nativePlayer(true, replayPath, trace => { replayed = trace }), {
  ...sampleOptions, seed: nativePlayerShrink.seed, path: nativePlayerShrink.counterexamplePath, endOnFailure: true
})
assert.equal(nativeReplay.failed, true)
assert.deepEqual(nativeReplay.counterexample[0], nativeInitial)
assert.deepEqual(replayed, nativeTrace(nativeInitial, nativeCommands, true))

const nativeRaceShrink = await fast.check(nativeAutocomplete(true), {...sampleOptions, seed: raceSeeds.fast})
assert.equal(nativeRaceShrink.failed, true)
let nativeOrder
const nativeRaceReplay = await fast.check(nativeAutocomplete(true, trace => { nativeOrder = trace.order }), {
  ...sampleOptions, seed: nativeRaceShrink.seed, path: nativeRaceShrink.counterexamplePath, endOnFailure: true
})
assert.equal(nativeRaceReplay.failed, true)
assert.equal(checkCompletionOrder(nativeOrder, true), false)

console.log(JSON.stringify({shrunk: {
  searchTree: {seeds: treeSeeds, fluentNodes: treeSize(shrunkTree), fastNodes: treeSize(nativeTreeShrink.counterexample[0]),
    broadStartNodes: treeSize(startingBroadTree), broadShrunkNodes: treeSize(shrunkBroadTree), broadShrinkCalls,
    corpus: {startingFailures: failingTrees.length, minimizedTo: 5, shrinkCalls: corpusShrinkCalls}},
  musicPlayer: {
    seeds: playerSeeds, fluentTrace,
    fluentExecuted: checkPlayerTrace(playerSession(fluentTrace.initial, true), fluentTrace.actions).executed,
    fastExecuted: replayed.executed
  },
  autocomplete: {seeds: raceSeeds, fluentExactOrder: firstOrder, fastScheduledOrder: nativeOrder}
}}))
