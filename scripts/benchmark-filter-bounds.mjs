import {performance} from 'node:perf_hooks'
import {pathToFileURL} from 'node:url'

const fc = await import(process.argv[2] === undefined ? '../dist/index.js' : pathToFileURL(process.argv[2]))
const config = fc.strategy().withSampleSize(1)

let rejected = 0
function impossible() {
  const input = fc.integer(0, 2047).filter(() => { rejected++; return false })
  return fc.scenario().config(config).forall('x', input).then(() => true).check({seed: 42})
}
for (let i = 0; i < 5; i++) impossible()
rejected = 0
const batches = []
for (let batch = 0; batch < 7; batch++) {
  const start = performance.now()
  for (let i = 0; i < 25; i++) impossible()
  batches.push(performance.now() - start)
}
console.log(JSON.stringify({workload: 'impossible', rejected, medianMs: batches.toSorted((a, b) => a - b)[3]}))

for (const divisor of [2, 100]) {
  let accepted = 0
  let checksum = 0
  const batches = []
  for (let batch = 0; batch < 7; batch++) {
    const start = performance.now()
    for (let seed = 0; seed < 50; seed++) {
      let state = seed + 1
      const random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0
        return state / 4294967296
      }
      const picks = fc.integer(0, 9999).filter(x => x % divisor === 0).sample(64, random)
      accepted += picks.length
      for (const pick of picks) checksum += pick.value
    }
    batches.push(performance.now() - start)
  }
  console.log(JSON.stringify({workload: `one in ${divisor}`, accepted, checksum,
    medianMs: batches.toSorted((a, b) => a - b)[3]}))
}
