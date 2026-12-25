#!/usr/bin/env bash
set -euo pipefail
# Keep local provider settings out of every isolated test and build, including browser subprocesses.
for name in ${!AI_@} ${!MONITOR_AI_@} ${!OPENAI_@} ${!SPRING_AI_@}; do unset "$name"; done
export AI_LIVE_ENABLED=false
cd "$(dirname "$0")/.."
export NEXT_TELEMETRY_DISABLED=1
export PYTHONDONTWRITEBYTECODE=1
exec python3 scripts/verify.py "$@"
