#!/usr/bin/env bash
# Existing development tunnel only. Never start the service or run migrations.
set -euo pipefail
cd "$(dirname "$0")/.."
case "$#:${1:-}" in
  0:|1:--preview) token="" ;;
  2:--execute) token=$2; [[ "$token" =~ ^[0-9a-f]{32}$ ]] || exit 2 ;;
  *) echo '用法: scripts/reset-db.sh [--preview | --execute 预览指纹]' >&2; exit 2 ;;
esac
source .env.local
[[ "$DB_USER" == ai_monitor_workbench && "$PG_PORT" =~ ^[1-9][0-9]{0,4}$ ]] || exit 2
unset PGHOSTADDR PGSERVICE PGOPTIONS
PGPASSWORD="${DB_PASSWORD:?}" PGCONNECT_TIMEOUT=5 psql -Xw -v ON_ERROR_STOP=1 \
  -h 127.0.0.1 -p "$PG_PORT" -U "$DB_USER" -d ai_monitor_workbench \
  -v token="$token" -v port="$PG_PORT" <<'SQL'
SELECT :'token' <> '' AS execute \gset
\if :execute
BEGIN;
\else
BEGIN READ ONLY;
\endif
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
SET LOCAL row_security = off;
SELECT set_config('workbench.token', :'token', true) AS fingerprint,
       set_config('workbench.port', :'port', true) AS port \gset
DO $reset$
DECLARE
    target record;
    names text;
    rows_before bigint;
    signature text;
    token text := current_setting('workbench.token');
    history oid := 'public.flyway_schema_history'::regclass;
BEGIN
    IF current_database() <> 'ai_monitor_workbench' OR current_user <> 'ai_monitor_workbench'
       OR NOT EXISTS (SELECT FROM public.flyway_schema_history WHERE success)
       OR EXISTS (SELECT FROM public.flyway_schema_history WHERE NOT success) THEN
        RAISE EXCEPTION '目标库、用户或迁移历史不符合预期';
    END IF;
    signature := concat_ws('/',current_setting('workbench.port'),inet_server_addr(),inet_server_port(),
                           current_database(),current_user,history,
                           (SELECT max(installed_rank) FROM public.flyway_schema_history));
    RAISE NOTICE '目标 %，保留 public.flyway_schema_history', signature;
    FOR target IN
        SELECT c.oid, c.relkind, format('%I.%I', n.nspname,c.relname) AS name
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE c.relkind IN ('r','p','f','m') AND c.oid <> history
          AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
        ORDER BY n.nspname,c.relname
    LOOP
        IF target.relkind IN ('f','m') THEN
            RAISE EXCEPTION '发现外部表或物化视图 %，停止清理', target.name;
        END IF;
        IF token <> '' THEN
            EXECUTE 'LOCK TABLE ONLY ' || target.name || ' IN ACCESS EXCLUSIVE MODE';
        END IF;
        EXECUTE 'SELECT count(*) FROM ONLY ' || target.name INTO rows_before;
        RAISE NOTICE '%: % 行',target.name,rows_before;
        signature := signature || json_build_array(target.oid,target.name,rows_before)::text;
        names := concat_ws(', ',names,target.name);
    END LOOP;
    IF names IS NULL OR EXISTS (SELECT FROM public.analysis_job WHERE state IN ('queued','running')) THEN
        RAISE EXCEPTION '没有目标表或队列尚未排空';
    END IF;
    IF token = '' THEN
        RAISE NOTICE '仅预览。确认永久清空上述数据后执行 scripts/reset-db.sh --execute %', md5(signature);
        RETURN;
    END IF;
    IF token <> md5(signature) THEN
        RAISE EXCEPTION '目标或行数已变化，请重新预览';
    END IF;
    EXECUTE 'TRUNCATE TABLE ' || names || ' RESTART IDENTITY RESTRICT';
    FOR target IN
        SELECT format('%I.%I', n.nspname,c.relname) AS name
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE c.relkind IN ('r','p') AND c.oid <> history
          AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
    LOOP
        EXECUTE 'SELECT count(*) FROM ONLY ' || target.name INTO rows_before;
        IF rows_before <> 0 THEN RAISE EXCEPTION '% 仍有数据',target.name; END IF;
        RAISE NOTICE '%: 0 行',target.name;
    END LOOP;
END
$reset$;
COMMIT;
SQL
