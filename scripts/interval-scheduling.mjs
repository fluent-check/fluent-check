/** Prepare the precedence graph once when several workloads use the same constraints. */
export function compilePrecedence(jobCount, edges, charge) {
  if (!Number.isInteger(jobCount) || jobCount < 0 || jobCount > 32) {
    throw new RangeError('Expected at most 32 unit jobs')
  }
  const successors = Array.from({length: jobCount}, () => [])
  const remaining = new Array(jobCount).fill(0)
  for (const [before, after] of edges) {
    charge()
    if (!Number.isInteger(before) || !Number.isInteger(after) ||
        before < 0 || before >= jobCount || after < 0 || after >= jobCount) {
      throw new RangeError('Precedence edges must name jobs in the plan')
    }
    successors[before].push(after)
    remaining[after]++
  }

  const order = []
  for (let job = 0; job < jobCount; job++) {
    charge()
    if (remaining[job] === 0) order.push(job)
  }
  for (let cursor = 0; cursor < order.length; cursor++) {
    for (const after of successors[order[cursor]]) {
      charge()
      if (--remaining[after] === 0) order.push(after)
    }
  }
  return {successors, order}
}

/** Find a schedule for unit jobs on one worker with up to 32 integer slots. */
export function scheduleIntervals(slotCount, jobs, {successors, order}, charge) {
  if (!Number.isInteger(slotCount) || slotCount < 0 || slotCount > 32 || successors.length !== jobs.length) {
    throw new RangeError('Expected a matching precedence plan and at most 32 slots')
  }
  if (jobs.length !== order.length || jobs.length > slotCount) return undefined
  if (jobs.length === 0) return []

  const releases = new Array(jobs.length)
  const deadlines = new Array(jobs.length)
  for (let job = 0; job < jobs.length; job++) {
    charge()
    const {release, deadline} = jobs[job]
    if (!Number.isInteger(release) || !Number.isInteger(deadline) ||
        release < 0 || deadline >= slotCount || release > deadline) {
      throw new RangeError('Expected a nonempty integer window within the available slots')
    }
    releases[job] = release
    deadlines[job] = deadline
  }

  for (const before of order) {
    for (const after of successors[before]) {
      charge()
      releases[after] = Math.max(releases[after], releases[before] + 1)
    }
  }
  for (let cursor = order.length - 1; cursor >= 0; cursor--) {
    const before = order[cursor]
    for (const after of successors[before]) {
      charge()
      deadlines[before] = Math.min(deadlines[before], deadlines[after] - 1)
    }
  }

  // Bucket jobs by deadline. A word of active buckets avoids scanning empty buckets.
  const head = new Array(slotCount).fill(-1)
  // Once a job joins its bucket, its deadline entry can hold the link to the next job.
  const next = deadlines
  let active = 0
  for (let job = jobs.length - 1; job >= 0; job--) {
    charge()
    const deadline = deadlines[job]
    if (releases[job] > deadline) return undefined
    next[job] = head[deadline]
    head[deadline] = job
    active |= 1 << deadline
  }

  let free = 0xffffffff >>> (32 - slotCount)
  // Each release is needed only until its own job has been placed.
  const schedule = releases
  while (active !== 0) {
    charge()
    const bucket = active & -active
    const deadline = 31 - Math.clz32(bucket)
    for (let job = head[deadline]; job !== -1; job = next[job]) {
      charge()
      const eligible = free & (0xffffffff << releases[job])
      const earliest = eligible & -eligible
      const slot = 31 - Math.clz32(earliest)
      if (earliest === 0 || slot > deadline) return undefined
      schedule[job] = slot
      free ^= earliest
    }
    active ^= bucket
  }
  return schedule
}
