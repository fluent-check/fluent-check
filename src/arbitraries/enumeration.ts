import type {Arbitrary} from './Arbitrary.js'
import type {FluentPick} from './types.js'

export function enumerableComponents<A>(arbitraries: Iterable<Arbitrary<A>>): Iterable<FluentPick<A>>[] | undefined {
  const domains: Iterable<FluentPick<A>>[] = []
  for (const arbitrary of arbitraries) {
    const domain = arbitrary.enumerate()
    if (domain === undefined) return undefined
    domains.push(domain)
  }
  return domains
}

/** Walk a product in component order, holding only the current path and its iterators. */
export function enumerateProduct<A>(
  domains: readonly Iterable<FluentPick<unknown>>[],
  combine: (picks: readonly FluentPick<unknown>[]) => FluentPick<A>
): Iterable<FluentPick<A>> {
  return {
    *[Symbol.iterator]() {
      const active: (Iterator<FluentPick<unknown>> | undefined)[] = []
      const picks: FluentPick<unknown>[] = []
      let depth = 0
      try {
        while (depth >= 0) {
          const domain = domains[depth]
          if (domain === undefined) {
            yield combine(picks)
            depth--
            continue
          }

          const iterator = active[depth] ??= domain[Symbol.iterator]()
          const next = iterator.next()
          if (next.done === true) {
            active[depth] = undefined
            // An empty component makes the whole product empty, regardless of its prefix.
            if (picks[depth] === undefined) return
            depth--
          } else {
            picks[depth] = next.value
            depth++
          }
        }
      } finally {
        for (let index = active.length - 1; index >= 0; index--) active[index]?.return?.()
      }
    }
  }
}
