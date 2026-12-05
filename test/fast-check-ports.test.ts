import {expect} from 'chai'
import {describe, it} from 'mocha'
import * as fc from '../src/index.js'
import {checksOnlyChildren, isSearchTree, searchTreeProperty, treeSize} from '../examples/fast-check/search-tree.js'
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
