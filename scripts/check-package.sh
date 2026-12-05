#!/usr/bin/env bash
set -euo pipefail

project_dir=$(cd "$(dirname "$0")/.." && pwd)
scratch_dir=$(mktemp -d)
trap 'rm -rf -- "$scratch_dir"' EXIT

if [[ $# -eq 0 ]]; then
  tarball="$scratch_dir/$(cd "$project_dir" && npm pack --silent --pack-destination "$scratch_dir")"
else
  tarball="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
fi

mkdir "$scratch_dir/consumer"
cd "$scratch_dir/consumer"
printf '%s\n' '{"private":true,"type":"module"}' > package.json
npm install --ignore-scripts --no-audit --no-fund --no-package-lock "$tarball"

cat > smoke.ts <<'EOF'
import {integer, oneof, prop, scenario, strategy, tuple, type FluentResult} from 'fluent-check'

const result: FluentResult<{value: number}> = scenario()
  .forall('value', integer(7, 7))
  .then(({value}) => value < 7)
  .check({seed: 42})

result.assertCounterExample({value: 7})

const scheduler = scenario()
  .config(strategy().withExhaustive().withSampleSize(6))
  .forall('jobs', tuple(integer(1, 2), integer(1, 2)))
  .exists('worker', integer(0, 1))
  .then(({jobs, worker}) => jobs[worker] === 1)

const evidence = scheduler.check().evidence
if (evidence.kind !== 'proven-fail' || evidence.bindings.jobs?.join(',') !== '2,2') {
  throw new Error('Expected an exact refutation with jobs [2, 2]')
}
if (scheduler.replay(evidence, {maxTests: 2}).outcome !== 'proven-fail') {
  throw new Error('Expected exact replay of the failing schedule')
}
if (scheduler.replay(evidence, {maxTests: 1}).outcome !== 'exhausted') {
  throw new Error('Expected replay to exhaust the smaller budget')
}

const positional = prop(oneof([null, 'ready']).filter(value => value !== null), value => value.length === 0)
const failure = positional.check({seed: 42}).evidence
if (failure.kind !== 'counterexample' || failure.bindings.arg0 !== 'ready') {
  throw new Error('Expected a typed positional counterexample')
}
positional.replay(failure).assertCounterExample({arg0: 'ready'})

const mixed = prop(2, 'a', integer(4, 4), (limit, label, n) => n <= limit + label.length)
const mixedEvidence = mixed.check({seed: 42}).evidence
if (mixedEvidence.kind !== 'counterexample') throw new Error('Expected a counterexample for fixed inputs')
const fixed: {arg0: 2; arg1: 'a'; arg2: number} = mixedEvidence.bindings
mixed.replay(mixedEvidence).assertCounterExample(fixed)
EOF

"$project_dir/node_modules/.bin/tsc" --ignoreConfig --strict --noEmit --target es2024 --module nodenext smoke.ts
node smoke.ts
node "$project_dir/scripts/check-type-inference.mjs"
