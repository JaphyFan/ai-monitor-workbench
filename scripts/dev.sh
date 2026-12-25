#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f .env.local ]] || { echo '请按 .env.local.example 配置 .env.local' >&2; exit 1; }
source .env.local
# Do not pass credentials inherited from the launching shell to build tools, the tunnel or Next.js.
model_vars=(AI_LIVE_ENABLED AI_PROTOCOL AI_BASE_URL AI_MODEL AI_API_KEY AI_RESPONSE_FORMAT
            AI_TOKEN_PARAMETER AI_CONNECT_TIMEOUT AI_REQUEST_TIMEOUT AI_MAX_OUTPUT_TOKENS AI_AUTHORIZATION_FILE)
export -n "${model_vars[@]}"
for name in ${!MONITOR_AI_@} ${!OPENAI_@}; do unset "$name"; done
: "${ATLAS_SSH:?缺少 Atlas SSH 目标}" "${DB_PASSWORD:?缺少专用库密码}" "${DB_USER:?缺少数据库用户}"
for port in "$PG_PORT" "$API_PORT" "$WEB_PORT"; do
  [[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] && ((port <= 65535)) || exit 2
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then
    echo "本地端口 $port 已占用" >&2
    exit 1
  fi
done
[[ "$DB_USER" == ai_monitor_workbench && "$ATLAS_SSH" != -* ]] || exit 2
for name in ${!SPRING_@}; do unset "$name"; done
export -n DB_PASSWORD
[[ -x apps/web/node_modules/.bin/next ]] || (cd apps/web && pnpm install --frozen-lockfile --ignore-scripts)
(cd services/business-service && ./mvnw -q -DskipTests package)
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait || true
}
trap cleanup EXIT
trap 'exit 0' INT TERM
ssh -NT -o BatchMode=yes -o StrictHostKeyChecking=yes -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 -L "127.0.0.1:$PG_PORT:127.0.0.1:5432" "$ATLAS_SSH" &
tunnel=$!
pids+=("$tunnel")
for i in {1..30}; do
  kill -0 "$tunnel"
  if pg_isready -q -h 127.0.0.1 -p "$PG_PORT" -U "$DB_USER" -d ai_monitor_workbench; then break; fi
  sleep 0.3
done
kill -0 "$tunnel"
identity=$(PGPASSWORD="$DB_PASSWORD" psql -XwAt -h 127.0.0.1 -p "$PG_PORT" -U "$DB_USER" -d ai_monitor_workbench \
  -c "select current_database(),current_user,count(*) from pg_tables where schemaname='public'")
[[ "$identity" == "ai_monitor_workbench|ai_monitor_workbench|"* ]] || exit 3
echo "数据库、用户、现有表数 $identity"
(
  cd services/business-service
  export "${model_vars[@]}"
  export SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE=3 SPRING_DATASOURCE_HIKARI_MINIMUM_IDLE=1
  export DB_PASSWORD SPRING_DATASOURCE_USERNAME="$DB_USER" SERVER_PORT="$API_PORT" SERVER_ADDRESS=127.0.0.1 BIND_ADDRESS=127.0.0.1
  export DB_URL="jdbc:postgresql://127.0.0.1:$PG_PORT/ai_monitor_workbench"
  exec java -jar target/business-service-0.1.0.jar
) &
api=$!
pids+=("$api")
for i in {1..90}; do
  kill -0 "$api"
  if curl -fs --max-time 2 "http://127.0.0.1:$API_PORT/actuator/health/readiness" >/dev/null; then break; fi
  sleep 1
done
curl -fsS "http://127.0.0.1:$API_PORT/actuator/health/readiness"
(
  cd apps/web
  export BUSINESS_URL="http://127.0.0.1:$API_PORT"
  exec node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p "$WEB_PORT"
) &
pids+=("$!")
while true; do
  for pid in "${pids[@]}"; do kill -0 "$pid" || exit 1; done
  sleep 2
done
