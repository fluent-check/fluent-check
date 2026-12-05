import * as fc from '../../src/index.js'
import {exactSize, type FluentPick} from '../../src/arbitraries/index.js'
import type {CheckableScenario} from './checkable-scenario.js'

export type Tree = {value: number; left: Tree | null; right: Tree | null}
type Classifier = (tree: Tree) => boolean

export const minKey = -1
export const maxKey = 1
export const treeDepth = 3

const noChild = fc.constant(null)
const leaf = (value: number): Tree => ({value, left: null, right: null})
const leafDomain = (value: fc.Arbitrary<number>) => fc.record({value, left: noChild, right: noChild})

function fullTree(levels: number): fc.Arbitrary<Tree> {
  const value = fc.integer(minKey, maxKey)
  if (levels === 1) return leafDomain(value)
  const child = fullTree(levels - 1)
  return fc.union<Tree>(leafDomain(value), fc.record({value, left: child, right: child}))
}

function locallyOrderedTree(levels: number, min: number, max: number): fc.Arbitrary<Tree> {
  const alternatives: fc.Arbitrary<Tree>[] = []
  for (let key = min; key <= max; key++) {
    const value = fc.constant(key)
    alternatives.push(leafDomain(value))
    if (levels > 1 && key < maxKey) {
      // Each child uses its parent's key. The bounds deliberately reset at the next edge.
      const left = locallyOrderedTree(levels - 1, minKey, key)
      const right = locallyOrderedTree(levels - 1, key + 1, maxKey)
      alternatives.push(fc.record({value, left, right}))
    }
  }
  return fc.union(...alternatives)
}

function* replaceSubtree(tree: Tree, replace: (tree: Tree) => Tree | undefined): Iterable<Tree> {
  const replacement = replace(tree)
  if (replacement !== undefined) yield replacement
  if (tree.left !== null) {
    for (const left of replaceSubtree(tree.left, replace)) yield {...tree, left}
  }
  if (tree.right !== null) {
    for (const right of replaceSubtree(tree.right, replace)) yield {...tree, right}
  }
}

class TreeCandidates extends fc.Arbitrary<Tree> {
  constructor(private readonly picks: FluentPick<Tree>[]) { super() }

  override size() { return exactSize(this.picks.length) }
  override pick(generator: () => number) { return this.picks[Math.floor(generator() * this.picks.length)] }
  override enumerate() { return this.picks }
  override canGenerate(pick: FluentPick<Tree>) {
    const equal = this.equals()
    return this.picks.some(candidate => equal(candidate.value, pick.value))
  }

  // The runner's batch API traverses the finite candidates in order without drawing repeats.
  override sample(count = 10) { return this.picks.slice(0, count) }
  override sampleUnique(count = 10, corners: FluentPick<Tree>[] = [], generator = Math.random) {
    return corners.length === 0 ? this.sample(count) : super.sampleUnique(count, corners, generator)
  }
}

class SearchTreeArbitrary extends fc.Arbitrary<Tree> {
  constructor(private readonly domain: fc.Arbitrary<Tree>, private readonly priority?: fc.Arbitrary<Tree>) { super() }

  override size() { return this.domain.size() }
  override enumerate() { return this.domain.enumerate() }
  override cornerCases() { return this.domain.cornerCases() }
  override canGenerate(pick: FluentPick<Tree>) { return this.domain.canGenerate(pick) }

  override pick(generator: () => number) {
    const branch = this.priority !== undefined && generator() >= 0.75 ? this.priority : this.domain
    return branch.pick(generator)
  }

  override shrink({value}: FluentPick<Tree>) {
    const pruned = replaceSubtree(value, tree => tree.left === null ? undefined : leaf(tree.value))
    const simplerKeys = replaceSubtree(value, tree => tree.value === 0 ? undefined : {...tree, value: 0})
    const candidates = [...pruned, ...simplerKeys]
      .map(tree => ({value: tree, original: tree})).filter(pick => this.canGenerate(pick))
    return candidates.length === 0 ? fc.empty() : new TreeCandidates(candidates)
  }
}

/** All full trees within the bounds, with size-weighted random generation. */
export function treeDomain(): fc.Arbitrary<Tree> {
  return new SearchTreeArbitrary(fullTree(treeDepth))
}

/** Every tree within the bounds whose immediate parent-child comparisons pass. */
export function locallyOrderedTreeDomain(): fc.Arbitrary<Tree> {
  return new SearchTreeArbitrary(locallyOrderedTree(treeDepth, minKey, maxKey))
}

/** The full exact domain, with a quarter of random draws spent on locally ordered trees. */
export function mixedTreeDomain(): fc.Arbitrary<Tree> {
  return new SearchTreeArbitrary(fullTree(treeDepth), locallyOrderedTree(treeDepth, minKey, maxKey))
}

export function isSearchTree(tree: Tree): boolean {
  const pending = [{node: tree, lower: -Infinity, upper: Infinity}]
  while (pending.length > 0) {
    const frame = pending.pop()
    if (frame === undefined) break
    const {node, lower, upper} = frame
    if (node.value <= lower || node.value > upper) return false
    if (node.left !== null) pending.push({node: node.left, lower, upper: node.value})
    if (node.right !== null) pending.push({node: node.right, lower: node.value, upper})
  }
  return true
}

/** Injected defect that checks parent/child edges and forgets constraints from ancestors. */
export function checksOnlyChildren(tree: Tree): boolean {
  const {left, right, value} = tree
  return (left === null || (left.value <= value && checksOnlyChildren(left))) &&
    (right === null || (right.value > value && checksOnlyChildren(right)))
}

function values(tree: Tree | null): number[] {
  if (tree === null) return []
  return [...values(tree.left), tree.value, ...values(tree.right)]
}

// Check each subtree against all its descendants, before recursing. Equal keys belong on the left.
function reference(tree: Tree | null): boolean {
  if (tree === null) return true
  return values(tree.left).every(value => value <= tree.value) &&
    values(tree.right).every(value => value > tree.value) &&
    reference(tree.left) && reference(tree.right)
}

export function agreesWithTreeOracle(tree: Tree, classify: Classifier): boolean {
  return classify(tree) === reference(tree)
}

export function treeSize(tree: Tree | null): number {
  return tree === null ? 0 : 1 + treeSize(tree.left) + treeSize(tree.right)
}

export function searchTreeProperty(
  classify: Classifier = isSearchTree,
  strategy = fc.strategies.default,
  domain = mixedTreeDomain()
): CheckableScenario<{tree: Tree}> {
  return fc.scenario()
    .config(strategy)
    .forall('tree', domain)
    .then(({tree}) => agreesWithTreeOracle(tree, classify))
}
