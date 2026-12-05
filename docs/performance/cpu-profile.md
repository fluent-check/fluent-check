# CPU Profile Analysis

This document records the historical full-suite startup profile. The current runner profile covers warmed workloads with separate CPU captures and timing runs. [Runner performance](runner-profile.md)

## Profile Summary

Based on V8 CPU profiler output (125 ticks sampled):

| Category | Ticks | Percentage |
|----------|-------|------------|
| C++ internals | 115 | 92.0% |
| JavaScript | 7 | 5.6% |
| GC | 1 | 0.8% |
| Shared libs | 3 | 2.4% |

## Top Functions by Category

### C++ Entry Points

1. **V8 Debugger Agent Hash Table** (47.2%)
   - Internal profiler overhead
   - Not representative of actual library performance

2. **task_get_special_port** (16.8%)
   - macOS Mach port operations
   - System call overhead

3. **mig_get_reply_port** (10.4%)
   - Mach IPC operations
   - File system interactions

4. **kernelrpc_vm_map** (8.8%)
   - Memory mapping operations
   - Module loading

### JavaScript Functions

| Function | Ticks | Notes |
|----------|-------|-------|
| normalizeString (node:path) | 4 | Path resolution |
| set (source_map_cache) | 1 | Source map processing |
| realpathSync (node:fs) | 1 | File resolution |
| assert | 1 | Validation |

FluentCheck functions did not register in this short sample.

## Flame Graph Analysis

The flame graph generated for this baseline revealed:

### Wide Sections (Long Execution Time)

1. **Module Loading Stack**
   - `wrapSafe` → `compileForInternalLoader` → `requireBuiltin`
   - Expected: Test framework and dependencies loading

2. **File System Operations**
   - `readFileSync` → `defaultLoadImpl` → `loadSource`
   - Expected: Reading test files and source maps

3. **Path Resolution**
   - `resolveExports` → `stat` → `tryFile`
   - Expected: Module resolution

### Narrow Sections (Potential Hotspots)

No library hotspots registered in this startup sample. The dedicated runner profiles provide evidence about generation and traversal.

## Function-Level Analysis

### FluentCheck Core Functions

None of the following FluentCheck functions appeared in the profile:
- `Arbitrary.pick()` - Value generation
- `Arbitrary.shrink()` - Counterexample minimization  
- `FluentStrategy` methods - Test orchestration
- `statistics.ts` functions - Statistical calculations

These functions need longer, workload-specific captures to measure their cost.

### Test Framework Overhead

Mocha test framework operations that appeared:
- `js-yaml` parsing (`.mocharc.yml` configuration)
- `yargs-parser` (CLI argument processing)
- `supports-color` (terminal color detection)

These are one-time startup costs and don't affect test execution.

## Recommendations

### For Library Maintainers

1. Use the runner workloads to measure steady-state CPU costs.
2. Track test execution time in CI to catch suite regressions.
3. Profile a focused workload when a specific operation slows down.

### For Users

1. **Use appropriate strategies** - `strategies.fast` for quick iteration
2. **Limit sample sizes** - Default sample size is 1000; reduce it when you need faster feedback
3. **Consider test isolation** - Profile specific slow tests separately

## Profiling Commands

```bash
# Generate new CPU profile
npm run profile:cpu -- --raw-only

# Generate flame graph only
npm run profile:cpu -- --flame-only

# View processed profile
cat profiles/cpu_profile_*.txt

# Open flame graph
open profiles/flamegraph_*/index.html
```

## Historical Comparison

The historical capture contained 125 ticks, with 5.6% in JavaScript and 0.8% in GC. Compare warmed builds on the same workload and check the work performed before interpreting timing changes. [Runner workloads](runner-profile.md)
