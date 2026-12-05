import type {CoverNode, CoverTableNode, ScenarioNode} from '../../Scenario.js'
import type {CoverageObservations} from '../types.js'

const emptyCounts = () => ({generated: 0, eligible: 0, evaluated: 0})

/** Draw-local bookkeeping for coverage checks. Classification callbacks run once, before setup. */
export class CoverageTally {
  readonly #matches: number[] = []
  #evaluated = false
  readonly totals = emptyCounts()
  readonly byTarget: ReturnType<typeof emptyCounts>[] = []
  readonly thresholds: number[] = []
  readonly #coverSlots = new Map<CoverNode<never>, number>()
  readonly #tableSlots = new Map<CoverTableNode<never>, ReadonlyMap<string, number>>()

  constructor(nodes: readonly ScenarioNode<never>[]) {
    for (const node of nodes) {
      if (node.type === 'cover') {
        this.#coverSlots.set(node, this.byTarget.push(emptyCounts()) - 1)
        this.thresholds.push(node.requiredPercentage)
      } else if (node.type === 'coverTable') {
        const slots = new Map(Object.entries(node.categories).map(([label, threshold]) => {
          this.thresholds.push(threshold)
          return [label, this.byTarget.push(emptyCounts()) - 1]
        }))
        this.#tableSlots.set(node, slots)
      }
    }
  }

  begin() {
    this.totals.generated++
    this.#matches.length = 0
    this.#evaluated = false
  }

  match(node: CoverNode<never>) { this.#match(this.#coverSlots.get(node)) }
  matchCategory(node: CoverTableNode<never>, category: string) { this.#match(this.#tableSlots.get(node)?.get(category)) }

  #match(index: number | undefined) {
    if (index === undefined) return
    const counts = this.byTarget[index]
    if (counts !== undefined) {
      counts.generated++
      this.#matches.push(index)
    }
  }

  markEvaluated() { this.#evaluated = true }

  finish(eligible: boolean) {
    const evaluated = Number(this.#evaluated)
    const accepted = Number(eligible)
    this.totals.eligible += accepted
    this.totals.evaluated += evaluated
    for (const index of this.#matches) {
      const counts = this.byTarget[index]
      if (counts !== undefined) {
        counts.eligible += accepted
        counts.evaluated += evaluated
      }
    }
  }

  observations(): CoverageObservations {
    return {totals: this.totals, byTarget: this.byTarget}
  }
}
