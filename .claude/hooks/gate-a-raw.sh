#!/usr/bin/env bash
# Gate A: validates data/raw/*.json via scripts/gates/gate-a.mjs when data-agent stops.
set -u
cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 2
node scripts/gates/gate-a.mjs
exit $?
