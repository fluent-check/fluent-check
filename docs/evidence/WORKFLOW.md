# Running evidence studies

From the repository root, install the locked JavaScript dependencies and synchronize the Python environment with uv. Run the setup command again when the Python lockfile changes.

```sh
npm ci
npm run evidence:setup
```

## Select studies

The executor lists registered studies and tags. Some historical registry entries refer to scripts absent from this checkout. For a reproducible run, use a study whose TypeScript and Python paths exist in the registry, or use the revision recorded in the study.

```sh
npm run evidence:study -- --list-studies
npm run evidence:study -- calibration --quick
npm run evidence:quick
```

`evidence:quick` selects the core studies with reduced samples and `evidence` selects the core studies with their full settings. `evidence:apparatus` and `evidence:all` select larger groups. The executor stops when a study or its analysis fails. Use the named command above to run an individual study. [Study registry](../../scripts/evidence/registry.ts) · [Script reference](../../scripts/evidence/README.md)

## Outputs and analysis

Each study generates its data with TypeScript and, when registered, runs a Python analysis with `analysis/.venv/bin/python`. Study output lives under `docs/evidence/raw/`; any plots are written by the individual analysis. The report in [Evidence](README.md) describes the recorded experiments.

For analysis of existing data, use `npm run evidence:study -- calibration --analysis-only`. The scripts record their configuration and use seeded trials. Keep the library revision and study options with the output when comparing results. For the current statistical assumptions, see [confidence and coverage](../statistical-confidence.md).
