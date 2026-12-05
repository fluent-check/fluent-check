import {expect} from 'chai'
import {describe, it} from 'mocha'
import * as fc from '../src/index.js'
import {
  checksOnlyChildren, isSearchTree, locallyOrderedTreeDomain, searchTreeProperty, treeDomain, treeSize
} from '../examples/fast-check/search-tree.js'
import {assessTreeCoverage, discoverTreeFailure} from '../examples/fast-check/search-tree-guidance.js'
import {checkPlayerTrace, musicPlayerProperty, playerSession, type Action} from '../examples/fast-check/music-player.js'
import {autocompleteProperty, checkCompletionOrder, completionOrders} from '../examples/fast-check/autocomplete.js'

describe('Fast-check example ports', () => {
  it('proves the search-tree classifier on the finite fixture and replays an ancestor violation', () => {
    const strategy = fc.strategy().withExhaustive().withSampleSize(2703)
    const proof = searchTreeProperty(isSearchTree, strategy).check()
    expect(proof.outcome).to.equal('proven-pass')
    expect(proof.statistics.testsRun).to.equal(2703)

    const mutant = searchTreeProperty(checksOnlyChildren, strategy)
    const evidence = mutant.check().evidence
    if (evidence.kind !== 'counterexample') throw new Error('Expected an invalid accepted tree')
    expect(treeSize(evidence.bindings.tree)).to.equal(5)
    expect(mutant.replay(evidence).evidence).to.deep.equal(evidence)
  })

  it('enumerates every locally ordered tree and refutes the mutant in that domain', () => {
    const broad = Array.from(treeDomain().enumerate() ?? [], pick => pick.value)
    const local = locallyOrderedTreeDomain()
    const localTrees = Array.from(local.enumerate() ?? [], pick => pick.value)
    expect(localTrees).to.have.length(21)
    expect(localTrees).to.have.deep.members(broad.filter(checksOnlyChildren))

    const exact = fc.strategy().withExhaustive().withSampleSize(21)
    expect(searchTreeProperty(isSearchTree, exact, local).check().outcome).to.equal('proven-pass')
    const mutant = searchTreeProperty(checksOnlyChildren, exact, local)
    const result = mutant.check()
    expect(result.statistics.testsRun).to.equal(3)
    if (result.evidence.kind !== 'counterexample') throw new Error('Expected an ancestor violation')
    expect(mutant.replay(result.evidence).evidence).to.deep.equal(result.evidence)
  })

  it('prunes the same failing seven-node tree to five nodes', () => {
    const broad = treeDomain()
    const original = searchTreeProperty(checksOnlyChildren, fc.strategy().withSampleSize(32), broad)
      .check({seed: 9}).evidence
    if (original.kind !== 'counterexample') throw new Error('Expected the original failing tree')
    expect(treeSize(original.bindings.tree)).to.equal(7)

    const shrink = fc.strategy().withSampleSize(32).withShrinking(200)
    const mutant = searchTreeProperty(checksOnlyChildren, shrink, broad)
    const result = mutant.check({seed: 9})
    if (result.evidence.kind !== 'counterexample') throw new Error('Expected a shrunk tree')
    expect(treeSize(result.evidence.bindings.tree)).to.equal(5)
    expect(mutant.replay(result.evidence).evidence).to.deep.equal(result.evidence)
  })

  it('uses weak broad coverage to reserve a separate budget for replayable targeted discovery', () => {
    const assessment = assessTreeCoverage(isSearchTree, {seed: 42})
    expect(assessment.statistics.testsRun).to.equal(1024)
    expect(assessment.statistics.coverageResults?.[0]?.status).to.equal('missed')
    const discovery = discoverTreeFailure(checksOnlyChildren, assessment, {seed: 1})
    expect(discovery.budget).to.deep.equal({broad: 24, locallyOrdered: 8})
    expect(discovery.broad.outcome).to.equal('sampled-pass')
    const focused = discovery.focused
    expect(focused?.statistics.confidenceReport).to.equal(undefined)
    if (focused?.evidence.kind !== 'counterexample') throw new Error('Expected a focused counterexample')
    expect(checksOnlyChildren(focused.evidence.bindings.tree)).to.equal(true)
    expect(searchTreeProperty(checksOnlyChildren).replay(focused.evidence).evidence).to.deep.equal(focused.evidence)
  })

  it('keeps the full broad budget when coverage is met and stops discovery on a broad failure', () => {
    const met = assessTreeCoverage(isSearchTree, {minimumLocalPercentage: 0, draws: 16})
    const broadOnly = discoverTreeFailure(isSearchTree, met, {seed: 1})
    expect(broadOnly.budget).to.deep.equal({broad: 32, locallyOrdered: 0})
    expect(broadOnly.broad.statistics.testsRun).to.equal(32)
    expect(broadOnly.focused).to.equal(undefined)

    const missed = assessTreeCoverage(isSearchTree)
    const failure = discoverTreeFailure(checksOnlyChildren, missed, {seed: 9})
    expect(failure.broad.outcome).to.equal('counterexample')
    expect(failure.focused).to.equal(undefined)
    expect(() => discoverTreeFailure(isSearchTree, missed, {draws: 8, focusedDraws: 8})).to.throw(RangeError)
  })

  it('skips duplicate tracks and replays a shrunk insert that changes the current track', () => {
    const duplicate: Action = {kind: 'insert', name: 'a', position: 0}
    const insert: Action = {kind: 'insert', name: 'b', position: 0}
    const actions = [duplicate, insert]
    expect(checkPlayerTrace(playerSession(['a'], false), actions)).to.deep.equal({passed: true, executed: [insert]})
    expect(checkPlayerTrace(playerSession(['a'], true), actions)).to.deep.equal({passed: false, executed: [insert]})

    const mutant = musicPlayerProperty(true, fc.strategy().withSampleSize(32).withShrinking(200))
    const evidence = mutant.check({seed: 42}).evidence
    if (evidence.kind !== 'counterexample') throw new Error('Expected the inserted track to change selection')
    expect(evidence.bindings.actions).to.have.length(1)
    expect(mutant.replay(evidence).evidence).to.deep.equal(evidence)
  })

  it('decides the six explicit autocomplete completion orders and replays a stale response', () => {
    const strategy = fc.strategy().withExhaustive().withSampleSize(completionOrders.length)
    const proof = autocompleteProperty(false, strategy).check()
    expect(proof.outcome).to.equal('proven-pass')
    expect(proof.statistics.testsRun).to.equal(6)
    expect(completionOrders.filter(order => !checkCompletionOrder(order, true))).to.have.length(4)

    const mutant = autocompleteProperty(true, strategy)
    const evidence = mutant.check().evidence
    if (evidence.kind !== 'counterexample') throw new Error('Expected a response-order counterexample')
    expect(evidence.bindings.order).to.deep.equal([0, 2, 1])
    expect(mutant.replay(evidence).evidence).to.deep.equal(evidence)
  })
})
