package com.japhy.demo;

import static org.junit.jupiter.api.Assertions.*;
import java.net.URI;
import java.net.http.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.*;
import com.japhy.demo.analysis.application.AnalysisService;
import com.japhy.demo.analysis.infrastructure.JobStore;
import com.japhy.demo.audit.Inspections;
import com.japhy.demo.audit.Review;
import com.japhy.demo.monitoring.Catalog;
import com.japhy.demo.monitoring.Monitoring;
import com.japhy.demo.workbench.application.WorkbenchService;
import com.japhy.demo.workbench.application.WorkbenchService.Command;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties={"monitor.worker=false","monitor.ai.live-enabled=false"})
class DatabaseTest {
    static final PostgreSQLContainer pg = new PostgreSQLContainer("postgres@sha256:1b1eb5b6a5814539681da4115da7c68dba070af277f94e0a771b05d3b2ff4b3a");
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry props) {
        pg.start();
        props.add("spring.datasource.url", pg::getJdbcUrl);
        props.add("spring.datasource.username", pg::getUsername);
        props.add("spring.datasource.password", pg::getPassword);
    }

    @Autowired JdbcClient db;
    @Autowired JobStore jobs;
    @Autowired AnalysisService analysis;
    @Autowired Inspections inspections;
    @Autowired WorkbenchService workbench;
    @Autowired TransactionTemplate transactions;
    @LocalServerPort int port;

    private record Upgrade(JdbcClient db, Flyway flyway) {}

    private static Monitoring.Recorded receipt(Command command, int generation, String message) {
        // Pin the original V5 field order independently of today's command handler.
        var request = new ArrayList<>(List.of(command.action(), Long.toString(command.revision()), command.task(),
                command.capture(), command.at(), command.asset(), command.platform(), command.from(), command.to(),
                Boolean.toString(command.fail())));
        if (command.action().equals("import")) request.add("a".repeat(64));
        return new Monitoring.Recorded(generation, request, true, message, "");
    }

    private Upgrade versionFive() throws Exception {
        String schema = "v5_" + UUID.randomUUID().toString().replace("-", "");
        var source = new DriverManagerDataSource(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
        Flyway.configure().dataSource(source).schemas(schema).defaultSchema(schema).target("5").load().migrate();
        source.setSchema(schema);
        var old = JdbcClient.create(source);
        assertEquals(schema, old.sql("select current_schema()").query(String.class).single());

        // V5 stored nine mapped arrays, with null runtime fields on seed attempts.
        var json = JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
        var input = json.readValue(new ClassPathResource("offline/seed_all.json").getContentAsByteArray(), Catalog.Input.class);
        var imported = new Command(UUID.fromString("00000000-0000-4000-8000-000000000001"),
                "import", "none", 0, "", "", "", "", "", "", "", false);
        var parsed = new Command(UUID.fromString("00000000-0000-4000-8000-000000000002"),
                "parse", "mock", 13, "P004|Gemini|2026-10-10", "CAP-0018-01", "", "", "", "", "", false);
        var receipts = Map.of(imported.id(), receipt(imported, 1, "导入完成"),
                parsed.id(), receipt(parsed, 2, "任务已提交"));
        old.sql("""
            insert into import_batch(id,digest,loaded,revision,generation,observed_at,catalog,receipts)
            values ('offline-v1',repeat('a',64),true,14,2,'2026-10-15 09:00',?::jsonb - 'metadata',?::jsonb)
            """).params(json.writeValueAsString(input), json.writeValueAsString(receipts)).update();
        old.sql("""
            insert into connector select x->>'connector_id',x->>'platform',x
              from import_batch, jsonb_array_elements(catalog->'connectors') x
            """).update();
        old.sql("""
            insert into asset select x->>'asset_id',x->>'brand_id',x
              from import_batch, jsonb_array_elements(catalog->'assets') x
            """).update();
        old.sql("""
            insert into intent select x->>'intent_id',x->>'asset_id',x
              from import_batch, jsonb_array_elements(catalog->'intents') x
            """).update();
        old.sql("""
            insert into expected_task select x->>'task_key',id,x->>'asset_id',x->>'platform',
              (x->>'business_date')::date,x->>'intent_id',(x->>'analysis_due_at')::timestamp,x
              from import_batch, jsonb_array_elements(catalog->'expected_tasks') x
            """).update();
        old.sql("""
            insert into task_attempt(id,task_key,attempt_no,state,queued_at,finished_at,error_code)
              select x->>'attempt_id',x->>'task_key',(x->>'attempt_no')::int,x->>'state',
                (x->>'queued_at')::timestamp,(x->>'finished_at')::timestamp,x->>'error_code'
              from import_batch, jsonb_array_elements(catalog->'task_attempts') x
            """).update();
        old.sql("""
            insert into collection_record(id,task_key,captured_at,data)
              select x->>'capture_id',x->>'task_key',(x->>'captured_at')::timestamp,x
              from import_batch, jsonb_array_elements(catalog->'collection_records') x
            """).update();
        old.sql("""
            insert into analysis_result(id,task_key,capture_id,result_version,analyzed_at,problem,data)
              select x->>'result_id',x->>'task_key',x->>'capture_id',(x->>'result_version')::int,
                (x->>'analyzed_at')::timestamp,'',x
              from import_batch, jsonb_array_elements(catalog->'analysis_results') x
            """).update();
        old.sql("""
            insert into recovery_fixture select x->>'task_key',x
              from import_batch, jsonb_array_elements(catalog->'recovery_fixtures') x
            """).update();
        old.sql("""
            insert into metric_snapshot select id,x->>'brand_id',x->>'platform',
              (x->>'business_date')::date,(x->>'generated_at')::timestamp,x
              from import_batch, jsonb_array_elements(catalog->'metric_snapshots') x
            """).update();
        return new Upgrade(old, Flyway.configure().dataSource(source).schemas(schema).defaultSchema(schema).load());
    }

    @Test void upgradeMovesTypedFieldsFromVersionSixAndDiscardsMalformedLegacyValues() throws Exception {
        var upgrade = versionFive();
        var old = upgrade.db();
        Flyway.configure().configuration(upgrade.flyway().getConfiguration()).target("6").load().migrate();
        assertEquals(9, old.sql("""
            select count(*) from information_schema.columns
            where table_schema=current_schema() and column_name='source_meta'
            """).query(Integer.class).single());
        old.sql("""
            update connector set source_meta='{"auth_mode":"none","connector_type":"offline","note":"","extra":1}'
            """).update();
        old.sql("""
            update asset set source_meta='{"industry":"食品","reference_claim":"说明"}'
            """).update();
        old.sql("update intent set source_meta='{\"language\":\"zh\"}'").update();
        old.sql("update expected_task set source_meta='{\"priority\":\"high\"}'").update();
        old.sql("""
            update task_attempt set source_meta=case id
                when 'ATT-0001-01' then '{"retry_count":0,"worker_id":"w1","source_mode":"offline"}'::jsonb
                when 'ATT-0003-01' then '{"retry_count":2147483647}'::jsonb
                when 'ATT-0004-01' then '{"retry_count":2147483648,"worker_id":42}'::jsonb
                when 'ATT-0005-01' then '{"retry_count":-1,"source_mode":null}'::jsonb
                when 'ATT-0006-01' then '{"retry_count":"1"}'::jsonb
                when 'ATT-0008-01' then '{"retry_count":1.5}'::jsonb
                else '{}'::jsonb end
            """).update();
        old.sql("update collection_record set source_meta='{\"source_kind\":\"sample\"}'").update();
        old.sql("""
            update analysis_result set source_meta='{"model_name":"sample-model","sentiment":"neutral"}'
            """).update();
        old.sql("""
            update recovery_fixture set source_meta=case when task_key='B001|ChatGPT|2026-10-10'
                then '{"expected_mentioned":false,"notes":"fixture","recovery_mode":"replay"}'::jsonb
                else '{"expected_mentioned":"false","notes":[]}'::jsonb end
            """).update();
        old.sql("update metric_snapshot set source_meta='{\"extra\":true}'").update();

        upgrade.flyway().migrate();
        upgrade.flyway().validate();
        assertEquals(0, old.sql("""
            select count(*) from information_schema.columns
            where table_schema=current_schema() and column_name='source_meta'
            """).query(Integer.class).single());
        assertTrue(old.sql("""
            select (select bool_and(auth_mode='none' and connector_type='offline' and note='') from connector)
               and (select bool_and(industry='食品' and reference_claim='说明') from asset)
               and (select bool_and(language='zh') from intent)
               and (select bool_and(priority='high') from expected_task)
               and (select bool_and(source_kind='sample') from collection_record)
               and (select bool_and(model_name='sample-model' and sentiment='neutral') from analysis_result)
            """).query(Boolean.class).single());
        assertTrue(old.sql("""
            select retry_count=0 and worker_id='w1' and source_mode='offline'
            from task_attempt where id='ATT-0001-01'
            """).query(Boolean.class).single());
        assertEquals(Integer.MAX_VALUE, old.sql("select retry_count from task_attempt where id='ATT-0003-01'")
                .query(Integer.class).single());
        assertEquals(0, old.sql("""
            select count(*) from task_attempt where id not in ('ATT-0001-01','ATT-0003-01')
              and (retry_count is not null or worker_id is not null or source_mode is not null)
            """).query(Integer.class).single());
        assertThrows(DataIntegrityViolationException.class, () -> old.sql("update task_attempt set retry_count=-1").update());
        assertTrue(old.sql("""
            select expected_mentioned is false and notes='fixture' and recovery_mode='replay'
            from recovery_fixture where task_key='B001|ChatGPT|2026-10-10'
            """).query(Boolean.class).single());
        assertEquals(0, old.sql("""
            select count(*) from recovery_fixture where task_key<>'B001|ChatGPT|2026-10-10'
              and (expected_mentioned is not null or notes is not null or recovery_mode is not null)
            """).query(Integer.class).single());
    }

    @Test void upgradeKeepsSeedsArchivedWorkActiveLeaseAndReceipts() throws Exception {
        var upgrade = versionFive();
        var old = upgrade.db();
        // The same attempt number is valid before and after a reset. Neither attempt belongs in the seed.
        old.sql("""
            insert into task_attempt(id,task_key,attempt_no,generation,action,state,queued_at,finished_at,capture_id,result_version)
            values ('00000000-0000-4000-8000-000000000003','P004|Gemini|2026-10-10',2,1,'collect','completed',
                    '2026-10-15 09:00','2026-10-15 09:00','MOCK-00000000-0000-4000-8000-000000000003',2),
                   ('00000000-0000-4000-8000-000000000002','P004|Gemini|2026-10-10',2,2,'parse','validating',
                    '2026-10-15 09:00',null,'CAP-0018-01',null)
            """).update();
        old.sql("""
            insert into collection_record
              select a.capture_id,a.task_key,a.generation,a.id,a.finished_at,
                     c.data || jsonb_build_object('capture_id',a.capture_id,'captured_at','2026-10-15T09:00','http_status',null)
              from task_attempt a join collection_record c using(task_key) where a.generation=1
            """).update();
        old.sql("""
            insert into analysis_result(id,task_key,generation,capture_id,result_version,analyzed_at,problem,data)
              select 'RESULT-' || a.id,a.task_key,a.generation,a.capture_id,a.result_version,a.finished_at,'',
                     r.data || jsonb_build_object('result_id','RESULT-' || a.id,'capture_id',a.capture_id,
                             'result_version',a.result_version,'analyzed_at','2026-10-15T09:00','model_mode','mock')
              from task_attempt a join analysis_result r using(task_key) where a.generation=1
            """).update();
        old.sql("""
            insert into analysis_job(request_key,operation,sample,state,attempt,available_at)
              select 'demo-' || a.id,a.id,c.data->>'raw_answer','running',3,now()+interval '1 hour'
              from task_attempt a join collection_record c on c.id=a.capture_id where a.generation=2
            """).update();
        var lease = old.sql("select id,operation,state,attempt,available_at from analysis_job").query().singleRow();
        var receipts = old.sql("select receipts::text from import_batch").query(String.class).single();
        var original = old.sql("select data->>'raw_answer' from collection_record where id='CAP-0018-01'")
                .query(String.class).single();
        Flyway.configure().configuration(upgrade.flyway().getConfiguration()).target("7").load().migrate();
        assertUpgradeError(upgrade, "Finish active workbench jobs before upgrading analysis");
        assertEquals("7",upgrade.flyway().info().current().getVersion().toString());
        assertEquals(lease, old.sql("select id,operation,state,attempt,available_at from analysis_job where sample is null")
                .query().singleRow());
        // Finish the previous version's pending operation before upgrading. No draft exists for V8 to resume.
        assertEquals(1,old.sql("""
                update task_attempt set state='failed',finished_at=queued_at,error_code='MODEL_TIMEOUT'
                where state='validating' and generation=2
                """).update());
        assertEquals(1,old.sql("""
                update analysis_job set state='failed',finished_at=now(),error_code='MODEL_TIMEOUT'
                where operation is not null
                """).update());
        upgrade.flyway().migrate();
        upgrade.flyway().validate();
        assertEquals("8", upgrade.flyway().info().current().getVersion().toString());
        assertEquals(13, old.sql("""
            select count(*) from information_schema.tables
            where table_schema=current_schema() and table_type='BASE TABLE' and table_name<>'flyway_schema_history'
            """).query(Integer.class).single());
        assertEquals(0, old.sql("""
            select count(*) from information_schema.columns
            where table_schema=current_schema() and column_name in ('catalog','data','receipts','source_meta')
            """).query(Integer.class).single());
        assertEquals(receipts, old.sql("select jsonb_object_agg(id,receipt)::text from import_batch where receipt is not null")
                .query(String.class).single());
        assertTrue(old.sql("select loaded and generation=2 and revision=14 from import_batch where id='offline-v1'")
                .query(Boolean.class).single());
        assertEquals(619, old.sql("""
            select (select count(*) from connector)+(select count(*) from asset)+(select count(*) from intent)
                 + (select count(*) from expected_task)+(select count(*) from task_attempt where generation=0)
                 + (select count(*) from collection_record where generation=0)+(select count(*) from analysis_result where generation=0)
                 + (select count(*) from recovery_fixture)+(select count(*) from metric_snapshot)
            """).query(Integer.class).single());
        assertTrue(old.sql("""
            select c.raw_answer=? and c.http_status is null and r.model_mode='mock' and r.result_version=2
            from collection_record c join task_attempt a on a.id=c.attempt_id
            join analysis_result r on r.capture_id=c.id where a.generation=1 and c.generation=1 and r.generation=1
            """).param(original).query(Boolean.class).single());
        assertTrue(old.sql("""
            select j.state='failed' and j.attempt=3 and j.sample is null and a.error_code='MODEL_TIMEOUT'
                and j.analysis_mode='mock' and a.analysis_mode='mock'
            from analysis_job j join task_attempt a on j.operation=a.id
            """).query(Boolean.class).single());
        assertThrows(DataIntegrityViolationException.class, () -> old.sql("""
                update task_attempt set capture_id='MOCK-00000000-0000-4000-8000-000000000003',capture_generation=1
                where generation=2
                """).update());
        assertThrows(DataIntegrityViolationException.class, () -> old.sql("""
                update expected_task set batch='00000000-0000-4000-8000-000000000002'
                """).update());
        assertThrows(DataIntegrityViolationException.class, () -> old.sql("update asset set brand_id='missing' where id='P004'").update());
        assertThrows(DataIntegrityViolationException.class, () -> old.sql("update expected_task set intent_id='I001' where asset_id='P004'").update());
        assertThrows(DataIntegrityViolationException.class, () -> old.sql("update task_attempt set state='unknown' where generation=2").update());
        assertThrows(DataIntegrityViolationException.class, () -> old.sql("insert into analysis_job(request_key) values ('missing-sample')").update());
    }

    @Test void upgradeReadsOnlyTheMatchingLegacyInspectionWithoutInventingIssues() throws Exception {
        var upgrade = versionFive();
        var old = upgrade.db();
        var archived = UUID.randomUUID();
        var current = UUID.randomUUID();
        var expected = new Review.Scan("Scope[asset=, platform=, from=2026-10-10, to=2026-10-13]",
                "2026-10-15T12:35:17", 144, 44, 8, 4, 2, 36, List.of(
                new Review.Difference("B001","Gemini","2026-10-10","2026-10-12T09:00",4,4,3,2,0.75,0.5),
                new Review.Difference("B002","Gemini","2026-10-11","2026-10-13T09:00",4,4,3,4,1.0,0.75),
                new Review.Difference("B002","Gemini","2026-10-12","2026-10-14T09:00",4,4,4,3,0.9167,0.6667),
                new Review.Difference("B002","Perplexity","2026-10-13","2026-10-15T09:00",4,4,4,3,1.0,1.0),
                new Review.Difference("B003","ChatGPT","2026-10-13","2026-10-15T09:00",4,4,4,3,1.0,1.0)), null);
        var at = LocalDateTime.parse(expected.time());
        // The old clock can also be at a custom instant with no successful inspection yet.
        var initial = at.plusSeconds(24);
        old.sql("update import_batch set observed_at=? where id='offline-v1'").param(initial).update();
        var scope = new Review.Scope("", "", LocalDate.of(2026,10,10), LocalDate.of(2026,10,13));
        old.sql("""
            insert into audit_run(id,batch,generation,scope,observed_at,revision,state,summary)
            select id,'offline-v1',generation,?,?,revision,'completed',?::jsonb - 'issues'
            from (values (?::uuid,1,1), (?::uuid,2,12)) runs(id,generation,revision)
            """).params(expected.scope(), at, new JsonMapper().writeValueAsString(expected), archived, current).update();
        upgrade.flyway().migrate();
        assertEquals(2, old.sql("""
            select count(*) from audit_run where issues is null and legacy_scope=? and scope_asset is null
                and not jsonb_exists(summary,'issues')
            """).param(expected.scope()).query(Integer.class).single());

        // Use the real AuditStore through its port. The schema change lasts only for this transaction.
        String schema = old.sql("select current_schema()").query(String.class).single();
        transactions.executeWithoutResult(status -> {
            db.sql("select set_config('search_path',?,true)").param(schema).query(String.class).single();
            assertEquals(schema, db.sql("select current_schema()").query(String.class).single());
            var preview=workbench.preview(new WorkbenchService.FileRequest("",true));
            assertEquals("",preview.error());
            assertEquals(0,preview.added());
            assertEquals(619,preview.skipped().size());
            assertTrue(preview.skipped().stream().allMatch(skip -> skip.reason().equals("已有相同记录")));
            var original = UUID.fromString("00000000-0000-4000-8000-000000000002");
            var historical = workbench.operation(original);
            assertTrue(historical.success());
            assertEquals(historical,workbench.execute(new Command(original,"parse","mock",13,
                    "P004|Gemini|2026-10-10","CAP-0018-01","","","","","",false)));
            assertThrows(IllegalStateException.class,()->workbench.execute(new Command(original,"parse","live",13,
                    "P004|Gemini|2026-10-10","CAP-0018-01","","","","","",false)));
            var currentView=workbench.read("","","","",current.toString());
            assertNull(currentView.scan());
            assertTrue(currentView.moments().containsAll(List.of(at, initial)));
            var inspect=new Command(UUID.randomUUID(),"inspect","none",currentView.revision(),"","","","","","","",false);
            var firstAfterUpgrade=workbench.execute(inspect).scanId();
            assertTrue(workbench.execute(new Command(UUID.randomUUID(),"time","none",currentView.revision(),"","",
                    at.toString(),"","","","",false)).success());
            var previousView=workbench.read("","","","",current.toString());
            assertEquals(expected,previousView.scan());
            assertTrue(previousView.moments().contains(initial));
            assertTrue(workbench.execute(new Command(UUID.randomUUID(),"time","none",currentView.revision()+1,"","",
                    currentView.at(),"","","","",false)).success());
            assertNull(workbench.read("","","","",current.toString()).scan());
            var restored=workbench.read("","","","",firstAfterUpgrade);
            assertTrue(restored.moments().contains(at));
            assertEquals(initial.toString(),restored.scan().time());
            assertNotNull(restored.scan().issues());
            assertThrows(java.util.NoSuchElementException.class, () ->
                    workbench.operation(UUID.fromString("00000000-0000-4000-8000-000000000001")));
            status.setRollbackOnly();
            var batch = new Catalog.Batch(14, 2, at);
            var scan = inspections.find(current, batch, scope).orElseThrow();
            assertEquals(expected, scan);
            assertNull(scan.issues());
            assertTrue(inspections.find(archived, batch, scope).isEmpty());
            assertTrue(inspections.find(current, new Catalog.Batch(14, 2, at.plusHours(3)), scope).isEmpty());
            var other = new Review.Scope("", "Gemini", scope.from(), scope.to());
            assertTrue(inspections.find(current, batch, other).isEmpty());
        });
    }

    @Test void mismatchedCatalogRollsBackWithoutLosingVersionFive() throws Exception {
        var upgrade = versionFive();
        var old = upgrade.db();
        old.sql("update import_batch set catalog=jsonb_set(catalog,'{assets,0,asset_name}',to_jsonb('目录冲突'::text))").update();
        assertRejectedUpgrade(upgrade, "V6 catalog mismatch");
        assertEquals(12, old.sql("select count(*) from asset where data->>'asset_name'<>'目录冲突'").query(Integer.class).single());
    }

    @Test void futureReceiptCannotBecomeVisibleInAnotherGeneration() throws Exception {
        var upgrade = versionFive();
        upgrade.db().sql("""
            update import_batch set receipts=jsonb_set(receipts,'{00000000-0000-4000-8000-000000000002,generation}','3')
            """).update();
        assertRejectedUpgrade(upgrade, "V6 invalid workspace receipt");
    }

    @Test void inconsistentJobInputRollsBackEvenAfterTheTableConversions() throws Exception {
        var upgrade = versionFive();
        var old = upgrade.db();
        old.sql("""
            insert into task_attempt(id,task_key,attempt_no,generation,action,state,queued_at,capture_id)
            values ('00000000-0000-4000-8000-000000000002','P004|Gemini|2026-10-10',2,2,'parse',
                    'queued','2026-10-15 09:00','CAP-0018-01')
            """).update();
        old.sql("""
            insert into analysis_job(request_key,operation,sample)
            values ('mismatch','00000000-0000-4000-8000-000000000002','不一致的旧原文')
            """).update();
        String captures = "select id,data::text from collection_record order by id";
        var before = old.sql(captures).query().listOfRows();
        assertRejectedUpgrade(upgrade, "V6 workbench queue input mismatch");
        assertEquals(before, old.sql(captures).query().listOfRows());
        assertEquals("不一致的旧原文", old.sql("select sample from analysis_job").query(String.class).single());
    }

    @Test void receiptsFromAnotherWorkspaceCannotBecomeOfflineReceipts() throws Exception {
        var upgrade = versionFive();
        upgrade.db().sql("""
            insert into import_batch(id,digest,revision,generation,observed_at,receipts)
                select 'other-workspace',digest,revision,generation,observed_at,receipts from import_batch
            """).update();
        upgrade.db().sql("update import_batch set receipts='{}' where id='offline-v1'").update();
        assertRejectedUpgrade(upgrade, "V6 invalid workspace ownership");
    }

    @Test void archivedActiveAttemptBlocksUpgradeWithoutLosingItsState() throws Exception {
        var upgrade = versionFive();
        upgrade.db().sql("""
            insert into task_attempt(id,task_key,attempt_no,generation,action,state,queued_at,capture_id)
            values ('00000000-0000-4000-8000-000000000003','P004|Gemini|2026-10-10',2,1,'parse',
                    'queued','2026-10-15 09:00','CAP-0018-01')
            """).update();
        assertEquals(1, upgrade.db().sql("""
            insert into analysis_job(request_key,operation,sample)
              select 'demo-' || a.id,a.id,c.data->>'raw_answer'
              from task_attempt a join collection_record c on c.id=a.capture_id where a.generation=1
            """).update());
        assertRejectedUpgrade(upgrade, "V6 invalid workbench generation");
        assertEquals(1, upgrade.db().sql("""
            select count(*) from task_attempt a join analysis_job j on j.operation=a.id
            join collection_record c on c.id=a.capture_id
            where a.generation=1 and a.state='queued' and a.finished_at is null
              and j.state='queued' and j.sample=c.data->>'raw_answer'
            """).query(Integer.class).single());
    }

    private static void assertRejectedUpgrade(Upgrade upgrade, String message) {
        var old = upgrade.db();
        String batches = "select id,generation,revision,catalog::text,receipts::text from import_batch order by id";
        var saved = old.sql(batches).query().listOfRows();
        assertUpgradeError(upgrade, message);
        assertEquals("5", upgrade.flyway().info().current().getVersion().toString());
        assertEquals(saved, old.sql(batches).query().listOfRows());
    }

    private static void assertUpgradeError(Upgrade upgrade, String message) {
        Throwable failure = assertThrows(FlywayException.class, upgrade.flyway()::migrate);
        while (failure.getCause() != null) failure = failure.getCause();
        var cause = assertInstanceOf(java.sql.SQLException.class, failure);
        assertEquals("P0001", cause.getSQLState());
        assertTrue(cause.getMessage().contains(message), cause::getMessage);
    }

    @Test void delivery() throws Exception {
        var sql = db.sql("insert into analysis_job(request_key,sample) values ('one','原文')");
        sql.update();
        assertThrows(DuplicateKeyException.class, sql::update);
        assertEquals(1, jobs.pending());
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/status"))
                .header("X-Request-ID","check-1").GET().build();
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(request,HttpResponse.BodyHandlers.ofString());
            assertEquals(200,response.statusCode());
            assertEquals("check-1",response.headers().firstValue("X-Request-ID").orElseThrow());
            var json = new JsonMapper();
            assertEquals(json.readTree("""
                    {"pending":1,"mode":"mock","requestId":"check-1","liveState":"disabled","liveModel":null}
                    """),
                    json.readTree(response.body()));
        }
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(jobs::claim);
            var second = pool.submit(new JobStore(db)::claim);
            var a = first.get();
            var b = second.get();
            assertNotEquals(a.isPresent(),b.isPresent());
            var lease = a.orElseGet(b::orElseThrow);
            assertTrue(jobs.retry(lease));
            assertTrue(db.sql("""
                select created_at is not null and finished_at is null and error_code='PROVIDER_ERROR'
                  from analysis_job where id=?
                """).param(lease.id()).query(Boolean.class).single());
            assertTrue(jobs.claim().isEmpty());
            db.sql("update analysis_job set available_at=now()").update();
            var old = jobs.claim().orElseThrow();
            db.sql("update analysis_job set available_at=now()").update();
            var recovered = new JobStore(db).claim().orElseThrow();
            assertFalse(jobs.complete(old,"late"));
            assertFalse(jobs.reject(old));
            assertTrue(jobs.cancel(recovered.id()));
            assertFalse(jobs.complete(recovered,"late"));
            assertTrue(db.sql("""
                select state='cancelled' and finished_at is not null and error_code='CANCELLED'
                  from analysis_job where id=?
                """).param(recovered.id()).query(Boolean.class).single());
        }
        db.sql("insert into analysis_job(request_key,sample) values ('two',E'证据行\\n其他内容')").update();
        analysis.poll();
        assertEquals("证据行", db.sql("""
            select draft from analysis_job where request_key='two' and created_at is not null
                and finished_at >= created_at and error_code=''
            """).query(String.class).single());
        assertEquals(0,jobs.pending());
    }
}
