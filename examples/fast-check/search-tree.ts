import * as fc from '../../src/index.js'
import type {CheckableScenario} from './checkable-scenario.js'

export type Tree = {value: number; left: Tree | null; right: Tree | null}
type Classifier = (tree: Tree) => boolean

export const minKey = -1
export const maxKey = 1
export const treeDepth = 3

function fullTree(levels: number): fc.Arbitrary<Tree> {
  const value = fc.integer(minKey, maxKey)
  const leaf = fc.record({value, left: fc.constant(null), right: fc.constant(null)})
  if (levels === 1) return leaf
  const child = fullTree(levels - 1)
  return fc.union<Tree>(leaf, fc.record({value, left: child, right: child}))
}

/** A small enumerable version of the upstream depth-bounded generator. */
export function treeDomain(): fc.Arbitrary<Tree> {
  return fullTree(treeDepth)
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
  strategy = fc.strategies.default
): CheckableScenario<{tree: Tree}> {
  return fc.scenario()
    .config(strategy)
    .forall('tree', treeDomain())
    .then(({tree}) => agreesWithTreeOracle(tree, classify))
}
