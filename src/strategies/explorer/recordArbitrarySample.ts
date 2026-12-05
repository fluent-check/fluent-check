import type {Arbitrary} from '../../arbitraries/index.js'
import type {StatisticsContext} from '../../statistics.js'

export function recordArbitrarySample(
  statistics: StatisticsContext,
  name: string,
  value: unknown,
  arbitrary: Arbitrary<unknown> | undefined
): void {
  const collector = statistics.getCollector(name)
  collector.recordSample(value, arbitrary ?? {
    cornerCases: () => [],
    hashCode: () => (sample: unknown) => typeof sample === 'number' ? sample | 0 : 0,
    equals: () => (left: unknown, right: unknown) => left === right
  })

  if (typeof value === 'number' && Number.isFinite(value)) collector.recordNumericValue(value)
  if (Array.isArray(value)) collector.recordArrayLength(value.length)
  if (typeof value === 'string') collector.recordStringLength(value.length)
}
