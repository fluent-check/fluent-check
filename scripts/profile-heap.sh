#!/usr/bin/env bash
#
# Heap/Memory Profiling Script for FluentCheck
#
# Generates heap profiles and GC traces from test suite execution.
# Output is written to the profiles/ directory.
#
# Usage:
#   ./scripts/profile-heap.sh              # Generate heap profile + GC trace
#   ./scripts/profile-heap.sh --heap-only  # Only generate heap profile
#   ./scripts/profile-heap.sh --gc-only    # Only trace GC events
#
# Prerequisites:
#   - Node.js 24 or later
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
HEAP_ONLY=false
GC_ONLY=false

for arg in "$@"; do
    case $arg in
        --heap-only)
            HEAP_ONLY=true
            ;;
        --gc-only)
            GC_ONLY=true
            ;;
        --help|-h)
            echo "Usage: $0 [--heap-only|--gc-only]"
            echo ""
            echo "Options:"
            echo "  --heap-only     Only generate heap profile"
            echo "  --gc-only       Only trace GC events"
            echo "  --help, -h      Show this help message"
            exit 0
            ;;
    esac
done

cd "$PROJECT_ROOT"

# Generate heap profile
if [ "$GC_ONLY" = false ]; then
    log_info "Generating heap profile..."
    log_info "This may take a few minutes..."
    
    HEAP_PROFILE="heap_profile_$TIMESTAMP.heapprofile"
    node --heap-prof --heap-prof-dir="$PROFILE_DIR" --heap-prof-name="$HEAP_PROFILE" \
        --enable-source-maps ./node_modules/mocha/bin/mocha.js 2>&1 | tee "$PROFILE_DIR/heap_test_output_$TIMESTAMP.log"
    test -s "$PROFILE_DIR/$HEAP_PROFILE"
    log_info "Heap profile generated: $PROFILE_DIR/$HEAP_PROFILE"
    log_info "Open in Chrome DevTools: chrome://inspect -> Open dedicated DevTools for Node -> Memory tab"
fi

# Trace GC events
if [ "$HEAP_ONLY" = false ]; then
    log_info "Tracing GC events..."
    
    GC_LOG="$PROFILE_DIR/gc_trace_$TIMESTAMP.log"
    
    # Run with GC tracing
    node --trace-gc --enable-source-maps ./node_modules/mocha/bin/mocha.js 2>&1 | tee "$GC_LOG"
    
    # Analyze GC trace
    log_info "GC trace saved: $GC_LOG"
    
    echo ""
    log_info "=== GC Summary ==="
    
    # Count GC events by type
    SCAVENGE_COUNT=$(grep -c "Scavenge" "$GC_LOG" || true)
    MARK_SWEEP_COUNT=$(grep -Ec "Mark-Compact|Mark-sweep" "$GC_LOG" || true)
    
    echo "  Scavenge (minor GC) events: $SCAVENGE_COUNT"
    echo "  Mark-Compact (major GC) events: $MARK_SWEEP_COUNT"
    
    GC_TIME=$(awk '
        match($0, /[0-9.]+ \/ [0-9.]+ ms/) {
            total += substr($0, RSTART, RLENGTH)
            samples++
        }
        END { if (samples > 0) printf "%.2f", total }
    ' "$GC_LOG")
    if [ -n "$GC_TIME" ]; then
        echo "  Approximate total GC pause time: ${GC_TIME} ms"
    fi
    
    # Show sample of GC events
    echo ""
    log_info "=== Sample GC Events (first 10) ==="
    grep -E "^\[" "$GC_LOG" 2>/dev/null | head -10 || true
fi

echo ""
log_info "Memory profiling complete!"
log_info "Output directory: $PROFILE_DIR"
echo ""
log_info "Analysis tips:"
echo "  - Load .heapprofile files in Chrome DevTools Memory tab"
echo "  - Look for large retained sizes and allocation counts"
echo "  - Frequent Scavenge GCs indicate high allocation rate"
echo "  - Mark-Compact GCs indicate memory pressure"
