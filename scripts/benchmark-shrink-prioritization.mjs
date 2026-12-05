import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const root = process.argv[2] === undefined
  ? new URL('../dist/', import.meta.url)
  : pathToFileURL(resolve(process.argv[2]) + '/')
const fc = await import(new URL('index.js', root))
const {FilteredArbitrary, withFilteredSampling} = await import(new URL('arbitraries/FilteredArbitrary.js', root))
const rng = fc.strategy().rngBuilder
const budget = 8
const seeds = 200
const modes = ['ordinary', 'boundary-first', 'reserve-ordinary']
const cases = [
  {name: 'lower threshold', min: 0, max: 100, initial: 90, filter: x => x >= 50, property: () => false},
  {name: 'upper threshold', min: -100, max: 0, initial: -90, filter: x => x <= -50, property: () => false},
  {name: 'disjoint filter', min: 0, max: 100, initial: 90, filter: x => x === 1 || x >= 50, property: () => false},
  {name: 'property excludes filter boundary', min: 0, max: 100, initial: 90, filter: x => x >= 50, property: x => x < 67},
  {name: 'sparse pair', min: 0, max: 100, initial: 90, filter: x => x === 13 || x === 90, property: () => false}
]

function candidateSource(input, current, prioritize) {
  const enabled = FilteredArbitrary.ENABLE_PATTERN_RECOGNITION
  FilteredArbitrary.ENABLE_PATTERN_RECOGNITION = prioritize
  try {
    return input.shrink(current)
  } finally {
    FilteredArbitrary.ENABLE_PATTERN_RECOGNITION = enabled
  }
}

function shrink(fixture, mode, seed) {
  return withFilteredSampling(mode !== 'ordinary', () => {
    let filterCalls = 0
    let filterRejects = 0
    const input = fc.integer(fixture.min, fixture.max).filter(value => {
      filterCalls++
      const valid = fixture.filter(value)
      if (!valid) filterRejects++
      return valid
    })
    const sample = rng(seed)
    for (let i = 0; i < 48; i++) input.pick(sample)

    const setupCalls = filterCalls
    filterCalls = 0
    filterRejects = 0
    let evaluations = 0
    const tested = []
    let firstImprovement = 0
    let current = {value: fixture.initial, original: fixture.initial}
    let ordinary
    let prioritized
    const draw = rng(seed + seeds)
    while (evaluations < budget) {
      const usePriority = mode === 'boundary-first' || (mode === 'reserve-ordinary' && evaluations % 2 === 1)
      const candidates = usePriority
        ? (prioritized ??= candidateSource(input, current, true))
        : (ordinary ??= candidateSource(input, current, false))
      const next = candidates.pick(draw)
      if (next === undefined) break
      evaluations++
      assert.ok(fixture.filter(next.value))
      assert.ok(Math.abs(next.value) < Math.abs(current.value))
      tested.push(next.value)
      if (!fixture.property(next.value)) {
        firstImprovement ||= evaluations
        current = next
        ordinary = undefined
        prioritized = undefined
      }
    }
    assert.ok(!fixture.property(current.value))
    return {value: current.value, setupCalls, filterCalls, filterRejects, evaluations, firstImprovement, tested}
  })
}

for (const fixture of cases) {
  assert.ok(fixture.filter(fixture.initial) && !fixture.property(fixture.initial))
  const domain = Array.from({length: fixture.max - fixture.min + 1}, (_, i) => fixture.min + i)
  const minimum = domain.filter(x => fixture.filter(x) && !fixture.property(x))
    .reduce((best, value) => Math.abs(value) < Math.abs(best) ? value : best, fixture.initial)
  for (const mode of modes) {
    const totals = {minima: 0, firstImprovement: 0, improvedRuns: 0, regret: 0, evaluations: 0,
      setupCalls: 0, filterCalls: 0, filterRejects: 0}
    const hash = createHash('sha256')
    for (let seed = 0; seed < seeds; seed++) {
      const run = shrink(fixture, mode, seed)
      hash.update(JSON.stringify(run))
      if (run.value === minimum) totals.minima++
      if (run.firstImprovement !== 0) totals.improvedRuns++
      totals.regret += Math.abs(run.value) - Math.abs(minimum)
      for (const stat of ['evaluations', 'setupCalls', 'filterCalls', 'filterRejects', 'firstImprovement']) {
        totals[stat] += run[stat]
      }
    }
    console.log(JSON.stringify({case: fixture.name, minimum, mode, budget, seeds, ...totals, trace: hash.digest('hex')}))
  }
}

// Stress the cost of processing a long observation history independent of candidate search.
withFilteredSampling(true, () => {
  const input = fc.integer(0, 10_000).filter(x => x >= 2000 && x <= 8000)
  const sample = rng(42)
  const setupStarted = performance.now()
  for (let i = 0; i < 12_000; i++) input.pick(sample)
  const setupMs = performance.now() - setupStarted
  const current = {value: 7900, original: 7900}
  const attempts = 50
  const times = []
  let checksum = 0
  for (let batch = 0; batch < 7; batch++) {
    const start = performance.now()
    for (let i = 0; i < attempts; i++) checksum += input.shrink(current).pick(() => 0.75)?.value ?? 0
    times.push(performance.now() - start)
  }
  console.log(JSON.stringify({profile: 'large observation history', attempts, setupMs, checksum,
    medianMs: times.toSorted((a, b) => a - b)[3]}))
})
