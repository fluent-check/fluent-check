/* eslint-disable @typescript-eslint/no-unused-vars */
import {autocompleteProperty} from '../../examples/fast-check/autocomplete.js'
import {musicPlayerProperty, type Action, type initialPlaylists} from '../../examples/fast-check/music-player.js'
import {searchTreeProperty, type Tree} from '../../examples/fast-check/search-tree.js'
import {assessTreeCoverage, discoverTreeFailure} from '../../examples/fast-check/search-tree-guidance.js'
import type {Equal, Expect} from './test-utils.types.js'

const tree = searchTreeProperty().check().evidence
if (tree.kind === 'counterexample') {
  type _Tree = Expect<Equal<typeof tree.bindings.tree, Tree>>
}

const focusedTree = discoverTreeFailure(() => false, assessTreeCoverage()).focused?.evidence
if (focusedTree?.kind === 'counterexample') {
  type _FocusedTree = Expect<Equal<typeof focusedTree.bindings.tree, Tree>>
  searchTreeProperty().replay(focusedTree)
}

const player = musicPlayerProperty().check().evidence
if (player.kind === 'counterexample') {
  type _Playlist = Expect<Equal<typeof player.bindings.initial, typeof initialPlaylists[number]>>
  type _Actions = Expect<Equal<typeof player.bindings.actions, readonly Action[]>>
  // @ts-expect-error The player session is recomputed during replay.
  player.bindings.session
}

const race = autocompleteProperty()
race.replay({kind: 'counterexample', bindings: {order: [0, 2, 1]}})
// @ts-expect-error The finite domain requires a complete permutation of request IDs.
race.replay({kind: 'counterexample', bindings: {order: [0, 0, 1]}})
