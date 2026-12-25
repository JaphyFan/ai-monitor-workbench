#!/usr/bin/env bash
set -euo pipefail
# Keep local provider settings out of every isolated test and build, including browser subprocesses.
for name in ${!AI_@} ${!MONITOR_AI_@} ${!OPENAI_@} ${!SPRING_AI_@}; do unset "$name"; done
export AI_LIVE_ENABLED=false
cd "$(dirname "$0")/.."
export DB_PASSWORD="$(openssl rand -hex 24)"
export PG_PORT='' API_PORT='' WEB_PORT=''
project="monitor-check-$(openssl rand -hex 6)"
stack() { docker compose -p "$project" -f compose.yaml -f scripts/smoke.yaml "$@"; }
trap 'stack down --timeout 8 --rmi local' EXIT
stack up --build --wait --wait-timeout 90
export WEB_URL="http://$(stack port web 3000)"
api="http://$(stack port business 8080)"
curl -fsS --max-time 5 "$api/actuator/health/liveness" | grep -q UP
curl -fsS --max-time 5 "$api/api/v1/status" | python3 -c 'import json,sys; s=json.load(sys.stdin);assert s["pending"]==0 and s["mode"]=="mock" and s["liveState"]=="disabled" and s["liveModel"] is None and s["liveIssue"] is None and s["requestId"]'
(cd apps/web && MONITOR_ISOLATED=1 pnpm e2e "$@")
