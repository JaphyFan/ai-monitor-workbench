package com.japhy.demo.monitoring.infrastructure;

import static com.japhy.demo.monitoring.Catalog.*;

import com.japhy.demo.monitoring.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
class OfflineStore implements Monitoring {
    private final JdbcClient db;
    private final JdbcTemplate jdbc;
    private final JsonMapper json = JsonMapper.builder().build();
    private final OfflineQueries queries;

    OfflineStore(JdbcClient db, JdbcTemplate jdbc) {
        this.db = db;
        this.jdbc = jdbc;
        queries = new OfflineQueries(db);
    }

    public Catalog.Package upload(String file, boolean demo) {
        if (file == null || demo != file.isEmpty()) throw new IllegalArgumentException("请选择文件或内置测试数据");
        if (!demo) return ImportReader.read(file);
        try {
            return ImportReader.read(new ClassPathResource("offline/seed_all.json")
                    .getContentAsString(StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new IllegalArgumentException("内置测试数据不可用，请检查内置文件或选择本地文件");
        }
    }

    public Settings settings() { return queries.settings(); }
    public Input seed(List<Result> results, List<Report> reports) { return queries.seed(results, reports); }
    public Data history(String task) { return queries.history(task); }
    public Data history(String asset, String platform, LocalDate from, LocalDate to) {
        return queries.history(asset, platform, from, to);
    }
    public Data recovered() { return queries.recovered(); }

    public boolean hasTasks(LocalDate through) {
        if (through == null) return db.sql("select exists(select 1 from expected_task)").query(Boolean.class).single();
        return db.sql("select exists(select 1 from expected_task where business_date<=?)")
                .param(through).query(Boolean.class).single();
    }

    public String assetName(String id) {
        return db.sql("select asset_name from asset where id=?").param(id).query(String.class).single();
    }

    public String taskForAttempt(String id) {
        return db.sql("""
                select task_key from task_attempt
                where id=? and generation=(select generation from import_batch where id=?)
                """).params(id, BATCH).query(String.class).single();
    }

    public Batch batch(boolean lock) {
        LocalDateTime initial = LocalDate.now().atStartOfDay();
        if (lock) db.sql("insert into import_batch(id,digest,observed_at) values(?,?,?) on conflict do nothing")
                .params(BATCH, "", initial).update();
        return db.sql("select revision,generation,observed_at from import_batch where id=?" +
                        (lock ? " for update" : ""))
                .param(BATCH).query((rs, n) -> new Batch(rs.getLong("revision"),
                        rs.getInt("generation"), rs.getObject("observed_at", LocalDateTime.class)))
                .optional().orElse(new Batch(0, 1, initial));
    }

    public Optional<Recorded> receipt(UUID id) {
        return db.sql("select receipt from import_batch where id=? and receipt is not null")
                .param(id.toString()).query((rs, n) -> json.readValue(rs.getString(1), Recorded.class)).optional();
    }

    public void record(UUID id, Recorded receipt, ImportStats stats) {
        var request = receipt.request();
        String digest = "import".equals(request.getFirst()) ? request.getLast() : "";
        int count = db.sql("""
                insert into import_batch(id,digest,revision,generation,observed_at,receipt,
                                         import_revision,added_count,skipped_count)
                select ?,?,?,?,observed_at,?::jsonb,?,?,? from import_batch where id=?
                on conflict do nothing
                """).params(id.toString(), digest, Long.parseLong(request.get(1)), receipt.generation(),
                        json.writeValueAsString(receipt), stats == null ? null : stats.revision(),
                        stats == null ? null : stats.added(), stats == null ? null : stats.skipped(), BATCH).update();
        if (count != 1) throw new IllegalStateException("操作已登记");
    }

    private <T> void insert(String sql, List<T> rows, Function<T, Object[]> parameters) {
        if (!rows.isEmpty()) jdbc.batchUpdate(sql, rows.stream().map(parameters).toList());
    }

    public void publish(Imports.Change change, LocalDateTime at, long revision) {
        var d = change.added();
        insert("""
                insert into connector(id,platform,collection_mode,endpoint,rate_limit_per_minute,enabled,
                                      import_revision,auth_mode,connector_type,note)
                values(?,?,?,?,?,?,?,?,?,?)
                """, d.connectors(), r -> {
                    var fields = d.meta("connectors", r.connector_id());
                    return new Object[]{r.connector_id(), r.platform(), r.collection_mode(), r.endpoint(),
                            r.rate_limit_per_minute(), r.enabled(), revision, fields.get("auth_mode"),
                            fields.get("connector_type"), fields.get("note")};
                });
        insert("""
                insert into asset(id,brand_id,asset_name,brand_name,official_domain,tenant_id,active,
                                  import_revision,industry,reference_claim)
                values(?,?,?,?,?,?,?,?,?,?)
                """, d.assets(), r -> {
                    var fields = d.meta("assets", r.asset_id());
                    return new Object[]{r.asset_id(), r.brand_id(), r.asset_name(), r.brand_name(), r.official_domain(),
                            r.tenant_id(), r.active(), revision, fields.get("industry"), fields.get("reference_claim")};
                });
        insert("""
                insert into intent(id,asset_id,question,intent_type,scenario,import_revision,language)
                values(?,?,?,?,?,?,?)
                """, d.intents(), r -> new Object[]{r.intent_id(), r.asset_id(), r.question(), r.intent_type(),
                r.scenario(), revision, d.meta("intents", r.intent_id()).get("language")});
        // The workspace row lock serializes imports. Number only accepted tasks in file order.
        long lastTask = db.sql("select coalesce(max(task_no),0) from expected_task").query(Long.class).single();
        var numbers = java.util.stream.LongStream.rangeClosed(1, d.expected_tasks().size()).iterator();
        insert("""
                insert into expected_task(task_key,batch,asset_id,platform,business_date,intent_id,due_at,
                                          brand_id,tenant_id,question,import_revision,priority,task_no)
                values(?,?,?,?,?,?,?,?,?,?,?,?,?)
                """, d.expected_tasks(), r -> new Object[]{r.task_key(), BATCH, r.asset_id(), r.platform(),
                r.business_date(), r.intent_id(), r.analysis_due_at(), r.brand_id(), r.tenant_id(), r.question(),
                revision, d.meta("expected_tasks", r.task_key()).get("priority"), lastTask + numbers.nextLong()});
        insert("""
                insert into task_attempt(id,task_key,attempt_no,state,queued_at,finished_at,error_code,
                                         import_revision,retry_count,worker_id,source_mode,task_no)
                values(?,?,?,?,?,?,?,?,?,?,?,(select task_no from expected_task where task_key=?))
                """, d.task_attempts(), r -> {
                    var fields = d.meta("task_attempts", r.attempt_id());
                    return new Object[]{r.attempt_id(), r.task_key(), r.attempt_no(), r.state(), r.queued_at(),
                            r.finished_at(), r.error_code(), revision, fields.get("retry_count"),
                            fields.get("worker_id"), fields.get("source_mode"), r.task_key()};
                });
        insert("""
                insert into collection_record(id,task_key,captured_at,raw_answer,source_url,http_status,payload_valid,
                                              import_revision,source_kind)
                values(?,?,?,?,?,?,?,?,?)
                """, d.collection_records(), r -> new Object[]{r.capture_id(), r.task_key(), r.captured_at(),
                r.raw_answer(), r.source_url(), r.http_status(), r.payload_valid(),
                revision, d.meta("collection_records", r.capture_id()).get("source_kind")});
        insert("""
                insert into recovery_fixture(task_key,raw_answer,source_url,import_revision,
                                             expected_mentioned,notes,recovery_mode)
                values(?,?,?,?,?,?,?)
                """, d.recovery_fixtures(), r -> {
                    var fields = d.meta("recovery_fixtures", r.task_key());
                    return new Object[]{r.task_key(), r.raw_answer(), r.source_url(), revision,
                            fields.get("expected_mentioned"), fields.get("notes"), fields.get("recovery_mode")};
                });
        int count = db.sql("""
                update import_batch set revision=?,observed_at=?,digest=?
                where id=? and revision=?
                """).params(revision, at, change.preview().digest(), BATCH, revision - 1).update();
        if (count != 1) throw new IllegalStateException("数据版本已变化");
    }

    public boolean busy() {
        return db.sql("select exists(select 1 from task_attempt where generation>0 and finished_at is null)")
                .query(Boolean.class).single();
    }

    public ScheduleState scheduleState(LocalDateTime through) {
        return db.sql("""
                select (select coalesce(max(import_revision),0) from import_batch) as imported,
                       count(*) as scheduled, count(*) filter(where finished_at is null)>0 as pending
                from task_attempt where generation=(select generation from import_batch where id=?)
                    and action='parse' and before_state=? and queued_at<=?
                """).params(BATCH,SCHEDULED,through).query(ScheduleState.class).single();
    }

    public void changeClock(LocalDateTime at) {
        if (busy()) throw new IllegalStateException("任务处理中");
        db.sql("""
                update import_batch set observed_at=?,revision=revision+1 where id=?
                """).params(at, BATCH).update();
    }

    private void changed() { db.sql("update import_batch set revision=revision+1 where id=?").param(BATCH).update(); }

    public void begin(String id, String key, String action, String before, String capture, String mode) {
        begin(id,key,action,before,capture,mode,null);
    }

    public void schedule(String id, String key, String capture, LocalDateTime at) {
        begin(id,key,"parse",SCHEDULED,capture,"mock",at);
    }

    private void begin(String id, String key, String action, String before, String capture, String mode, LocalDateTime at) {
        // The caller holds the workspace lock. Refuse to start if the next number cannot cross the Web boundary.
        int count = db.sql("""
                insert into task_attempt(id,task_key,attempt_no,generation,action,state,queued_at,before_state,capture_id,capture_generation,analysis_mode,task_no)
                select ?,t.task_key,n.last_no+1,b.generation,?,'queued',coalesce(?,b.observed_at),?,nullif(?,''),
                       (select generation from collection_record where id=nullif(?,'')),?,t.task_no
                from import_batch b join expected_task t on t.task_key=? cross join lateral (
                    select coalesce(max(attempt_no),0) as last_no from task_attempt
                    where task_key=t.task_key and generation in (0,b.generation)
                ) n where b.id=? and n.last_no < 9007199254740991
                """).params(id, action, at, before, capture, capture, mode, key, BATCH).update();
        if (count != 1) throw new IllegalStateException("尝试编号不可用");
        phase(id, "queued");
    }

    public Fixture fixture(String key) {
        return db.sql("select task_key,raw_answer,source_url from recovery_fixture where task_key=?")
                .param(key).query(Fixture.class).optional().orElseThrow(IllegalStateException::new);
    }

    public Capture collect(String id, Task t) {
        var f = fixture(t.task_key());
        var b = batch(false);
        var c = new Capture("MOCK-" + id, t.task_key(), t.asset_id(), t.platform(), t.business_date(),
                t.intent_id(), t.question(), f.raw_answer(), f.source_url(), b.at(), null, true);
        db.sql("""
                insert into collection_record(id,task_key,generation,attempt_id,captured_at,raw_answer,source_url,payload_valid)
                values(?,?,?,?,?,?,?,true)
                """).params(c.capture_id(), c.task_key(), b.generation(), id, b.at(), c.raw_answer(), c.source_url()).update();
        int count = db.sql("""
                update task_attempt set capture_id=?,capture_generation=generation where id=? and task_key=? and generation=?
                  and state='collecting' and capture_id is null and finished_at is null
                """).params(c.capture_id(), id, t.task_key(), b.generation()).update();
        if (count != 1) throw new IllegalStateException("采集操作已失效");
        return c;
    }

    public void phase(String id, String phase) {
        int count = db.sql("""
                update task_attempt set state=?,history=history||jsonb_build_object('state',?::text,'time',clock_timestamp())
                where id=? and generation>0 and finished_at is null
                """).params(phase, phase, id).update();
        if (count != 1) throw new IllegalStateException("尝试已结束");
        changed();
    }

    public void finish(String id, String error, String after, Long version) {
        String state = error.isEmpty() ? "completed" : "failed";
        int count = db.sql("""
                update task_attempt set state=?,history=history||jsonb_build_object('state',?::text,'time',clock_timestamp()),
                    error_code=?,after_state=?,result_version=?,finished_at=case when before_state=? then queued_at
                        else (select observed_at from import_batch where id=?) end
                where id=? and generation>0 and finished_at is null
                """).params(state, state, error, after, version, SCHEDULED, BATCH, id).update();
        if (count != 1) throw new IllegalStateException("尝试已结束");
        changed();
    }
}
