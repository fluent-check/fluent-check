import type {BoundTestCase} from '../strategies/types.js'

/**
 * Unwrap FluentPick values to plain values.
 */
export function unwrapBoundTestCase<Rec extends {}>(boundTestCase: BoundTestCase<Rec>): Rec {
  const result: Record<string, unknown> = {}
  for (const key in boundTestCase) {
    if (Object.prototype.hasOwnProperty.call(boundTestCase, key)) {
      const value = boundTestCase[key].value
      if (key === '__proto__') {
        Object.defineProperty(result, key, {value, enumerable: true, writable: true, configurable: true})
      } else {
        result[key] = value
      }
    }
  }
  return result as Rec
}
