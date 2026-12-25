package com.japhy.demo.monitoring.infrastructure;

import static com.japhy.demo.monitoring.Catalog.*;

import com.japhy.demo.monitoring.Catalog;
import com.japhy.demo.monitoring.Imports;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Stream;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.core.SimplePropertyRowMapper;
import java.sql.ResultSet;
import java.sql.SQLException;

/** Read projections for the current workspace, the immutable input and a task scope. */
final class OfflineQueries {
    private final JdbcClient db;

    OfflineQueries(JdbcClient db) {
        this.db = db;
    }

    private static final String SOURCES = """
            select id as connector_id,platform,collection_mode,endpoint,rate_limit_per_minute,enabled%s
            from connector order by id
            """;
    private static final String ASSETS = """
            select id as asset_id,asset_name,brand_id,brand_name,official_domain,tenant_id,active%s
            from asset order by brand_id,id<>brand_id,id
            """;
    private static final String INTENTS = """
            select id as intent_id,asset_id,question,intent_type,scenario%s from intent order by id
            """;

    Settings settings(Catalog.Package demo) {
        var dates = db.sql("""
                select business_date from expected_task
                union select business_date from metric_snapshot
                order by business_date
                """).query(LocalDate.class).list();
        var sources = db.sql(SOURCES.formatted("")).query(Source.class).list();
        var assets = db.sql(ASSETS.formatted("")).query(Asset.class).list();
        var intents = db.sql(INTENTS.formatted("")).query(Intent.class).list();
        if (dates.isEmpty() && sources.isEmpty() && assets.isEmpty()) {
            // Only a completely empty workspace previews the bundled configuration.
            var d = demo.input();
            return new Settings(demo.dates(), demo.moments(), d.connectors(), d.assets(), d.intents(),
                    d.expected_tasks().size(), d.task_attempts().size(), d.collection_records().size(),
                    d.analysis_results().size(), d.metric_snapshots().size(), d.recovery_fixtures().size());
        }
        var days = dates.isEmpty() ? demo.dates() : dates;
        var times = db.sql("select distinct generated_at from metric_snapshot")
                .query(LocalDateTime.class).list();
        return db.sql("""
                select (select count(*) from expected_task),
                       (select count(*) from task_attempt where generation=0),
                       (select count(*) from collection_record where generation=0),
                       (select count(*) from analysis_result where generation=0),
                       (select count(*) from metric_snapshot),
                       (select count(*) from recovery_fixture)
                """).query((rs, n) -> {
                    int planned = rs.getInt(1);
                    // Independent snapshots do not move the initial workspace clock.
                    var clocks = planned == 0 ? Stream.concat(demo.moments().stream(), times.stream()) : times.stream();
                    var moments = Imports.moments(days, clocks);
                    return new Settings(days, moments, sources, assets, intents, planned, rs.getInt(2),
                            rs.getInt(3), rs.getInt(4), rs.getInt(5), rs.getInt(6));
                }).single();
    }

    private static final String TASK_COLUMNS = """
            select t.task_key,t.asset_id,t.brand_id,t.tenant_id,t.intent_id,t.platform,
                   t.business_date,t.question,t.due_at as analysis_due_at%s
            from expected_task t
            """;
    private static final String TASKS = TASK_COLUMNS.formatted("");
    private static final String ATTEMPTS = """
            select a.id as attempt_id,a.task_key,a.attempt_no,a.state,a.queued_at,a.finished_at,a.error_code,
                   a.action,a.before_state,a.after_state,coalesce(a.capture_id,'') as capture_id,a.result_version
            from task_attempt a
            """;
    private static final String CAPTURES = """
            select c.id as capture_id,c.task_key,t.asset_id,t.platform,t.business_date,t.intent_id,t.question,
                   %s as raw_answer,%s as source_url,c.captured_at,c.http_status,c.payload_valid%s
            from collection_record c join expected_task t using(task_key)
            """;
    private static final String FULL_CAPTURES = CAPTURES.formatted("c.raw_answer", "c.source_url", "");
    private static final String SUMMARY_CAPTURES = CAPTURES.formatted("null::text", "null::text", "");

    Input seed(List<Result> results, List<Report> reports) {
        var seed = new Seed();
        var sources = seed.rows("connectors", Source.class, SOURCES);
        var assets = seed.rows("assets", Asset.class, ASSETS);
        var intents = seed.rows("intents", Intent.class, INTENTS);
        var tasks = seed.rows("expected_tasks", Task.class, TASK_COLUMNS + " order by t.task_key");
        // Never compare server-generated state ('seed', empty strings) with nullable import fields.
        var attempts = seed.rows("task_attempts", Attempt.class, """
                select id as attempt_id,task_key,attempt_no,state,queued_at,finished_at,error_code,
                       null::text as action,null::text as before_state,null::text as after_state,
                       null::text as capture_id,null::bigint as result_version%s
                from task_attempt where generation=0 order by task_key,attempt_no
                """);
        var captures = seed.rows("collection_records", Capture.class,
                CAPTURES.formatted("c.raw_answer", "c.source_url", "%s") + " where c.generation=0 order by c.id");
        var fixtures = seed.rows("recovery_fixtures", Fixture.class, """
                select task_key,raw_answer,source_url%s from recovery_fixture order by task_key
                """);
        var analysis = ImportReader.columns("analysis_results");
        db.sql("select id as result_id,model_name,sentiment from analysis_result where generation=0")
                .query(rs -> { seed.collect(analysis, rs); });
        return new Input(sources, assets, intents, tasks, attempts, captures, results, fixtures, reports, seed.fields);
    }

    // Read the optional columns alongside each seed row. Only import comparison needs them.
    private final class Seed {
        private final Map<String, Map<String, Map<String, Object>>> fields = new HashMap<>();

        <T> List<T> rows(String section, Class<T> type, String sql) {
            var spec = ImportReader.columns(section);
            var mapper = new SimplePropertyRowMapper<>(type);
            return db.sql(sql.formatted("," + String.join(",", spec.fields()))).query((rs, n) -> {
                collect(spec, rs);
                return mapper.mapRow(rs, n);
            }).list();
        }

        void collect(ImportReader.Metadata spec, ResultSet rs) throws SQLException {
            var values = new HashMap<String, Object>();
            for (var column : spec.fields()) {
                var value = rs.getObject(column);
                if (value != null) values.put(column, value);
            }
            if (!values.isEmpty()) fields.computeIfAbsent(spec.section(), k -> new HashMap<>())
                    .put(rs.getString(spec.id()), Map.copyOf(values));
        }
    }

    Data history(String task) {
        return history("t.task_key=:task", Map.of("task", task), true);
    }

    Data history(String asset, String platform, LocalDate from, LocalDate to) {
        String where = "t.business_date between :first and :last";
        var parameters = new HashMap<String, Object>();
        parameters.put("first", from);
        parameters.put("last", to);
        if (!asset.isEmpty()) {
            where += " and (t.asset_id=:asset or t.brand_id=:asset)";
            parameters.put("asset", asset);
        }
        if (!platform.isEmpty()) {
            where += " and t.platform=:platform";
            parameters.put("platform", platform);
        }
        return history(where, parameters, false);
    }

    private Data history(String where, Map<String, ?> params, boolean full) {
        var tasks = db.sql(TASKS + " where " + where + " order by t.business_date desc,t.intent_id,t.platform")
                .params(params).query(Task.class).list();
        if (tasks.isEmpty()) return new Data(tasks, List.of(), List.of(), Set.of());
        var bindings = new HashMap<String, Object>(params);
        bindings.put("workspace", BATCH);
        String generations = " in (0,(select generation from import_batch where id=:workspace))";
        var attempts = db.sql(ATTEMPTS + " join expected_task t using(task_key) where " + where
                        + " and a.generation" + generations + " order by a.attempt_no")
                .params(bindings).query(Attempt.class).list();
        var captures = db.sql((full ? FULL_CAPTURES : SUMMARY_CAPTURES) + " where " + where
                        + " and c.generation" + generations + " order by c.captured_at,c.id")
                .params(bindings).query(Capture.class).list();
        var keys = db.sql("select f.task_key from recovery_fixture f join expected_task t using(task_key) where " + where)
                .params(params).query(String.class).list();
        return new Data(tasks, attempts, captures, Set.copyOf(keys));
    }

    Data recovered() {
        String current = " where generation=(select generation from import_batch where id=?)";
        var attempts = db.sql(ATTEMPTS + current).param(BATCH).query(Attempt.class).list();
        var captures = db.sql(SUMMARY_CAPTURES + current).param(BATCH).query(Capture.class).list();
        return new Data(List.of(), attempts, captures, Set.of());
    }
}
