import * as fc from '../../src/index.js'
import {
  agreesWithTreeOracle, checksOnlyChildren, isSearchTree, locallyOrderedTreeDomain, searchTreeProperty,
  treeDomain, type Tree
} from './search-tree.js'

type Classifier = (tree: Tree) => boolean
type TreeResult = fc.FluentResult<{tree: Tree}, {tree: Tree}>
const localCategory = 'locally ordered'
const broadDomain = treeDomain()
const focusedDomain = locallyOrderedTreeDomain()

export interface TreeDiscovery {
  readonly coverageStatus: fc.CoverageResult['status']
  readonly budget: {readonly broad: number; readonly locallyOrdered: number}
  readonly broad: TreeResult
  readonly focused?: TreeResult
}

/** Assess the broad input distribution with independent draws. */
export function assessTreeCoverage(
  classify: Classifier = isSearchTree,
  {draws = 1024, minimumLocalPercentage = 5, seed = 42} = {}
): TreeResult {
  return fc.scenario().config(fc.strategy().withSampleSize(draws))
    .forall('tree', broadDomain)
    .cover(minimumLocalPercentage, ({tree}) => checksOnlyChildren(tree), localCategory)
    .then(({tree}) => agreesWithTreeOracle(tree, classify))
    .checkCoverage({seed, throwOnMiss: false})
}

/** Reserve some of the discovery budget for locally ordered inputs when their coverage is unestablished. */
export function discoverTreeFailure(
  classify: Classifier,
  assessment: TreeResult,
  {draws = 32, focusedDraws = 8, seed = 42} = {}
): TreeDiscovery {
  if (!Number.isSafeInteger(draws) || draws < 1 || !Number.isSafeInteger(focusedDraws) ||
      focusedDraws < 0 || focusedDraws >= draws) {
    throw new RangeError('The discovery budget must reserve at least one draw for broad search')
  }
  const coverageStatus = assessment.statistics.coverageResults?.find(result => result.label === localCategory)?.status
  if (coverageStatus === undefined) throw new Error('Run the broad tree coverage assessment first')
  const locallyOrdered = coverageStatus === 'met' ? 0 : focusedDraws
  const budget = {broad: draws - locallyOrdered, locallyOrdered}
  const broad = searchTreeProperty(classify, fc.strategy().withSampleSize(budget.broad), broadDomain).check({seed})
  if (locallyOrdered === 0 || broad.outcome === 'counterexample') return {coverageStatus, budget, broad}
  const focused = searchTreeProperty(classify, fc.strategy().withSampleSize(locallyOrdered), focusedDomain)
    .check({seed})
  return {coverageStatus, budget, broad, focused}
}
