import * as fc from '../../src/index.js'
import type {CheckableScenario} from './checkable-scenario.js'

export const queries = ['c', 'ca', 'car'] as const
const vocabulary = ['cable', 'camera', 'candle', 'car', 'carbon', 'carpet']
const requestIds = [0, 1, 2] as const
type RequestId = typeof requestIds[number]

export const completionOrders = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]
] as const satisfies ReadonlyArray<readonly RequestId[]>

export function suggestionsFor(query: string): string[] {
  return vocabulary.filter(word => word.includes(query)).slice(0, 3)
}

/** Headless state corresponding to the last-query, last-success and display behavior in the UI example. */
export function autocompleteCase(mutated: boolean) {
  const input = queries[2]
  let successfulQuery = ''
  let count = 0
  let passed = true
  const order: RequestId[] = []
  return {
    complete(id: RequestId, matches: readonly string[]) {
      order.push(id)
      const query = queries[id]
      if (!input.startsWith(query)) return
      if (!mutated && successfulQuery.length > query.length && input.startsWith(successfulQuery)) return
      successfulQuery = query
      const visible = matches.filter(word => word.startsWith(input)).length
      if (visible < count) passed = false
      count = visible
    },
    result() {
      return {passed, order: [...order]}
    }
  }
}

export function checkCompletionOrder(order: readonly RequestId[], mutated: boolean) {
  const example = autocompleteCase(mutated)
  for (const id of order) example.complete(id, suggestionsFor(queries[id]))
  return example.result().passed
}

export function autocompleteProperty(
  mutated = false,
  strategy = fc.strategies.default
): CheckableScenario<{order: typeof completionOrders[number]}> {
  return fc.scenario()
    .config(strategy)
    .forall('order', fc.oneof(completionOrders))
    .then(({order}) => checkCompletionOrder(order, mutated))
}
