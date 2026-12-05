# CI and packaging

CI and packaging are defined in `.github/workflows/`.

## Continuous integration

The Node.js CI workflow runs on pushes and pull requests targeting `main` or `master`. It also supports manual dispatch. Jobs use Node.js 24 and 26, install the locked dependencies, run lint and type checks, verify the packed library in a clean TypeScript consumer, and run the test suite with coverage. Each job uploads its coverage report. [Node.js workflow](../.github/workflows/node.js.yml)

Run the same checks locally from the repository root.

```sh
npm ci
npm run lint
npm run test:types
npm run test:package
npm run coverage
```

`test:package` builds a tarball with `npm pack`, installs it in a temporary project, and tests the emitted types and runtime. It checks fixed and generated positional inputs, mixed-quantifier refutation and replay, budget exhaustion, and TypeScript editor completions. To verify an existing package, run `npm run test:package -- /path/to/package.tgz`. [Package smoke script](../scripts/check-package.sh)

## Pull request checks

The PR workflow validates semantic titles, applies labels based on the changed paths, and labels the size of each change. Dependency updates are configured separately. [PR workflow](../.github/workflows/pull-request.yml) · [Label configuration](../.github/labeler.yml) · [Dependabot configuration](../.github/dependabot.yml)

## Release process

The npm workflow runs when a GitHub release is created. It verifies the release on Node.js 24, packs it, tests the packed artifact, and uploads the tarball. The publishing job downloads that artifact and runs `npm publish` with provenance using the repository's `NPM_TOKEN` secret. [Publishing workflow](../.github/workflows/npm-publish.yml)

A source push or a local `npm pack` only builds and tests the package. The roadmap records the deferred release and current installation instructions. [Installation](../README.md#installation) · [Release milestone](roadmap.md#1-ship-an-installable-release-and-one-complete-example)
