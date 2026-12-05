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
import {integer, scenario, type FluentResult} from 'fluent-check'

const result: FluentResult<{value: number}> = scenario()
  .forall('value', integer(7, 7))
  .then(({value}) => value < 7)
  .check({seed: 42})

result.assertCounterExample({value: 7})
EOF

"$project_dir/node_modules/.bin/tsc" --ignoreConfig --strict --noEmit --target es2024 --module nodenext smoke.ts
node smoke.ts
