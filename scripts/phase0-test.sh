#!/usr/bin/env bash
# Report all failures even when a smaller memory cap prevents boot.
set -eu
probe="$(dirname "$0")/phase0.cjs"
work=${1:?pass work directory}
status=0
for mib in 64 32 24 16; do
    if ! PHASE0_SINGLE=1 node "$probe" "$work" "$mib" 10; then
        if [[ "$mib" == 64 ]]; then status=1; fi
    fi
done
PHASE0_SINGLE=1 PHASE0_SUBSTITUTION=1 node "$probe" "$work" 64 2 || status=1
PHASE0_SINGLE=1 node "$probe" "$work" 64 workspace || status=1
node "$probe" "$work" 64 10 || status=1
exit "$status"
