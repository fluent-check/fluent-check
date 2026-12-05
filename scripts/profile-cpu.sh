#!/usr/bin/env bash
#
# CPU Profiling Script for FluentCheck
#
# Generates V8 CPU profiles and flame graphs from test suite execution.
# Output is written to the profiles/ directory.
#
# Usage:
#   ./scripts/profile-cpu.sh              # Generate V8 profile + flame graph
#   ./scripts/profile-cpu.sh --flame-only # Only generate the interactive flame graph
#   ./scripts/profile-cpu.sh --raw-only   # Only generate raw V8 profile
#
# Prerequisites:
#   - Node.js 24 or later
#   - npm ci
#

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
PROFILE_DIR="$PROJECT_ROOT/profiles"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

# Colors for output
GREEN='\033[0;32m'
NC='\033[0m' # No Color

log_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

# Ensure profiles directory exists
mkdir -p "$PROFILE_DIR"

# Parse arguments
FLAME_ONLY=false
RAW_ONLY=false

for arg in "$@"; do
    case $arg in
        --flame-only)
            FLAME_ONLY=true
            ;;
        --raw-only)
            RAW_ONLY=true
            ;;
        --help|-h)
            echo "Usage: $0 [--flame-only|--raw-only]"
            echo ""
            echo "Options:"
            echo "  --flame-only    Only generate the interactive flame graph"
            echo "  --raw-only      Only generate raw V8 profile"
            echo "  --help, -h      Show this help message"
            exit 0
            ;;
    esac
done

cd "$PROJECT_ROOT"

# Generate a V8 CPU profile for the local Speedscope viewer.
if [ "$RAW_ONLY" = false ]; then
    log_info "Recording CPU samples for the flame graph..."
    CPU_PROFILE="cpu_profile_$TIMESTAMP.cpuprofile"
    FLAMEGRAPH_DIR="$PROFILE_DIR/flamegraph_$TIMESTAMP"
    node --cpu-prof --cpu-prof-dir="$PROFILE_DIR" --cpu-prof-name="$CPU_PROFILE" \
        --enable-source-maps ./node_modules/mocha/bin/mocha.js 2>&1 | tee "$PROFILE_DIR/flamegraph_test_output_$TIMESTAMP.log"
    node ./scripts/render-flamegraph.mjs "$PROFILE_DIR/$CPU_PROFILE" "$FLAMEGRAPH_DIR"
    log_info "Open flame graph: $FLAMEGRAPH_DIR/index.html"
fi

if [ "$FLAME_ONLY" = false ]; then
    log_info "Generating raw V8 CPU profile..."
    V8_LOG="$PROFILE_DIR/v8_profile_$TIMESTAMP.log"
    node --prof --no-logfile-per-isolate --logfile="$V8_LOG" \
        --enable-source-maps ./node_modules/mocha/bin/mocha.js 2>&1 | tee "$PROFILE_DIR/test_output_$TIMESTAMP.log"

    log_info "Processing V8 profile: $V8_LOG"
    node --prof-process "$V8_LOG" > "$PROFILE_DIR/cpu_profile_$TIMESTAMP.txt"
    log_info "CPU profile processed: $PROFILE_DIR/cpu_profile_$TIMESTAMP.txt"

    echo ""
    log_info "=== Top JavaScript Functions by Self Time ==="
    awk '
        /\[JavaScript\]:/ { show = 1; next }
        show && (NF == 0 || ++lines > 20) { exit }
        show { print }
    ' "$PROFILE_DIR/cpu_profile_$TIMESTAMP.txt"
fi

echo ""
log_info "Profiling complete!"
log_info "Output directory: $PROFILE_DIR"
