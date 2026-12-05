export function permutations(slots) {
  if (slots.length === 0) return [[]]
  return slots.flatMap((slot, index) =>
    permutations(slots.toSpliced(index, 1)).map(suffix => [slot, ...suffix]))
}

export function compileSlotMasks(slotCount) {
  // The interval vocabulary for this fixture fits in a single word.
  return Array.from({length: slotCount}, (_, deadline) =>
    Array.from({length: deadline + 1}, (_, release) => (2 << deadline) - (1 << release)))
}

export function windowMask(table, {release, deadline}) {
  return table[deadline][release]
}

export function hasMatching(table, jobs, charge) {
  const owners = new Array(jobs.length).fill(-1)
  let seen = 0

  function augment(job) {
    let freeChoices = windowMask(table, jobs[job]) & ~seen
    while (freeChoices !== 0) {
      charge()
      const bit = freeChoices & -freeChoices
      seen |= bit
      const slot = 31 - Math.clz32(bit)
      const owner = owners[slot]
      if (owner === -1 || augment(owner)) {
        owners[slot] = job
        return true
      }
      freeChoices &= ~seen
    }
    return false
  }

  for (let job = 0; job < jobs.length; job++) {
    seen = 0
    if (!augment(job)) return false
  }
  return true
}

export function hasPrecedenceMatching(table, jobs, before, after, charge) {
  if (before === after) return false
  const first = jobs[before]
  const second = jobs[after]
  const restricted = jobs.slice()
  // Split the slots at a cut between the two jobs, then solve the restricted matching.
  for (let cut = first.release; cut < second.deadline; cut++) {
    charge()
    restricted[before] = {release: first.release, deadline: Math.min(first.deadline, cut)}
    restricted[after] = {release: Math.max(second.release, cut + 1), deadline: second.deadline}
    if (hasMatching(table, restricted, charge)) return true
  }
  return false
}
