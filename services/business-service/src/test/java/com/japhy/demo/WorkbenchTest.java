package com.japhy.demo;

import static org.junit.jupiter.api.Assertions.*;
import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.workbench.application.WorkbenchService;
import com.japhy.demo.workbench.application.WorkbenchService.Command;
import com.japhy.demo.analysis.application.ReplayService;
import com.japhy.demo.analysis.application.WorkPort;
import com.japhy.demo.monitoring.Monitoring;
import java.util.concurrent.Executors;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;
import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.*;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties={"monitor.worker=false","monitor.ai.live-enabled=false"})
class WorkbenchTest {
    static final PostgreSQLContainer pg = new PostgreSQLContainer("postgres@sha256:1b1eb5b6a5814539681da4115da7c68dba070af277f94e0a771b05d3b2ff4b3a");
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry props) {
        pg.start();
        props.add("spring.datasource.url", pg::getJdbcUrl);
        props.add("spring.datasource.username", pg::getUsername);
        props.add("spring.datasource.password", pg::getPassword);
    }
    @Autowired WorkbenchService service;
    @Autowired ReplayService worker;
    @Autowired JdbcClient db;
    @Autowired WorkPort jobs;
    @Autowired Monitoring monitoring;
    @Autowired com.japhy.demo.audit.Inspections inspections;
    @Autowired TransactionTemplate transactions;
    @LocalServerPort int port;

    private WorkbenchService.Snapshot state(){return service.read("","","","","");}
    private Command action(String action,String task,String cap){
        String mode=Set.of("parse","retry","collect").contains(action)?"mock":"none";
        return new Command(UUID.randomUUID(),action,mode,state().revision(),task,cap,"","","","","");
    }
    private int brand(){
        return (int)service.read("B002","","2026-10-10","2026-10-10","").rows().stream().filter(r->r.effective()).count();
    }
    private void run(String action,String key,String cap) {
        var command=action(action,key,cap);
        var ack=service.execute(command);
        assertTrue(ack.success());
        assertEquals(ack,service.execute(command));
        assertThrows(IllegalStateException.class,()->service.execute(new Command(command.id(),action,"mock",command.revision(),
                key,cap+"-changed","","","","","")));
        if(action.equals("parse")) {
            assertThrows(IllegalStateException.class,()->service.execute(new Command(command.id(),action,"live",
                    command.revision(),key,cap,"","","","","")));
        }
        for(int i=0;i<5 && service.detail(key).row().busy();i++){
            db.sql("update analysis_job set available_at=now() where state='queued'").update();
            worker.poll();
        }
        assertFalse(service.detail(key).row().busy());
    }

    @Test void secondMigrationKeepsExistingWorkspace() {
        String schema="workspace_"+UUID.randomUUID().toString().replace("-","");
        var source=new DriverManagerDataSource(pg.getJdbcUrl(),pg.getUsername(),pg.getPassword());
        var flyway=Flyway.configure().dataSource(source).schemas(schema).defaultSchema(schema).load();
        assertEquals(1,flyway.migrate().migrationsExecuted);
        source.setSchema(schema);
        var workspace=JdbcClient.create(source);
        assertEquals(schema,workspace.sql("select current_schema()").query(String.class).single());
        assertEquals("1",flyway.info().current().getVersion().toString());
        assertEquals(1,workspace.sql("insert into import_batch(id,digest,observed_at) values ('demo','sample',now())").update());
        assertEquals(0,workspace.sql("select count(*) from report_correction").query(Integer.class).single());
        flyway.validate();
        assertEquals(0,flyway.migrate().migrationsExecuted);
        assertTrue(workspace.sql("select generation=1 and receipt is null from import_batch where id='demo'")
                .query(Boolean.class).single());
    }

    private void verifyEmptyInspection(Command command) {
        var receipt=service.execute(command);
        assertEquals(new WorkbenchService.Receipt(true,"当前时点暂无可巡检数据",""),receipt);
        assertEquals(receipt,service.execute(command));
        assertEquals(receipt,service.operation(command.id()));
        assertFalse(db.sql("select exists(select 1 from audit_run where id=?)")
                .param(command.id()).query(Boolean.class).single());
    }

    private void verifyEmptyWorkspace() {
        var empty=state();
        assertEquals("",empty.at());
        assertTrue(empty.moments().isEmpty() && empty.dates().isEmpty());
        assertTrue(empty.sources().isEmpty() && empty.assets().isEmpty() && empty.intents().isEmpty());
        assertEquals(0,empty.planned()+empty.attempts()+empty.captures()+empty.analyses()+empty.reports()+empty.fixtures());
        assertThrows(IllegalArgumentException.class,()->service.execute(action("check","","")));
        assertTrue(service.read("","","2031-01-01","","").rows().isEmpty());
        assertTrue(service.read("","","","2000-01-01","").rows().isEmpty());
        assertThrows(IllegalArgumentException.class,()->service.execute(action("reset","","")));
        verifyEmptyInspection(action("inspect","",""));
        transactions.executeWithoutResult(tx->{
            tx.setRollbackOnly();
            db.sql("update import_batch set loaded=true where id='offline-v1'").update();
            assertFalse(state().hasData());
            verifyEmptyInspection(action("inspect","",""));
        });
        transactions.executeWithoutResult(tx->{
            tx.setRollbackOnly();
            assertThrows(IllegalArgumentException.class,()->service.execute(new Command(UUID.randomUUID(),
                    "time","none",state().revision(),"","","2026-10-12T12:00","","","","")));
            assertFalse(state().hasData());
        });
        transactions.executeWithoutResult(tx->{
            tx.setRollbackOnly();
            // An independent report exists without a task plan or import confirmation.
            db.sql("""
                insert into connector(id,platform,collection_mode,endpoint,rate_limit_per_minute,enabled)
                values('connector','ChatGPT','offline_fixture','fixture://ChatGPT',1,true)
                """).update();
            db.sql("""
                insert into asset(id,brand_id,asset_name,brand_name,official_domain,tenant_id,active)
                values('B002','B002','独立品牌','独立品牌','example.test','T1',true)
                """).update();
            db.sql("""
                insert into metric_snapshot(batch,brand_id,platform,business_date,generated_at,expected_tasks,
                                            reported_completed,reported_mention_rate)
                values('offline-v1','B002','ChatGPT','2026-10-10','2026-10-15 12:00',1,0,null)
                """).update();
            service.execute(new Command(UUID.randomUUID(),"time","none",state().revision(),"","","2026-10-12T09:00","","","",""));
            var independent=state();
            assertFalse(independent.hasData());
            assertEquals(0,independent.planned());
            assertEquals(1,independent.reports());
            assertEquals(1,independent.assets().size());
            assertEquals("独立品牌",independent.assets().getFirst().asset_name());
            verifyEmptyInspection(action("inspect","",""));
            service.execute(new Command(UUID.randomUUID(),"time","none",state().revision(),"","","2026-10-15T12:00","","","",""));
            assertTrue(state().hasData());
            assertTrue(state().rows().isEmpty());
            String scanId=service.execute(action("inspect","","")).scanId();
            var scan=service.read("","","","",scanId).scan();
            assertEquals(0,scan.total());
            assertEquals(1,scan.checked());
            assertEquals(1,scan.differences().size());
        });
    }

    private void verifyImportValidation(String raw) {
        var root=new JsonMapper().readTree(raw);
        for(String section:root.propertyNames()) {
            var row=(ObjectNode)root.get(section).get(0);
            row.put("unexpected_field","extra");
            var rejected=service.preview(new WorkbenchService.FileRequest(root.toString(),false));
            assertTrue(rejected.error().contains(section) && rejected.error().contains("未知字段"),section);
            assertEquals(0,rejected.added());
            row.remove("unexpected_field");
        }
        var attempt=(ObjectNode)root.get("task_attempts").get(0);
        var fixture=(ObjectNode)root.get("recovery_fixtures").get(0);
        for (String key : List.of("attempt_code","action","before_state","after_state","capture_id","result_version")) {
            attempt.putNull(key);
            assertTrue(service.preview(new WorkbenchService.FileRequest(root.toString(),false))
                    .error().contains(key));
            attempt.remove(key);
        }
        attempt.put("retry_count",-1);
        assertTrue(service.preview(new WorkbenchService.FileRequest(root.toString(),false))
                .error().contains("retry_count"));
        attempt.put("retry_count",0);
        fixture.put("expected_mentioned","false");
        assertTrue(service.preview(new WorkbenchService.FileRequest(root.toString(),false))
                .error().contains("expected_mentioned"));
        fixture.put("expected_mentioned",false);
        assertEquals(619,service.preview(new WorkbenchService.FileRequest(root.toString(),false)).added());
        attempt.putNull("retry_count");
        fixture.putNull("expected_mentioned");
        assertEquals(619,service.preview(new WorkbenchService.FileRequest(root.toString(),false)).added());
        assertEquals(0,db.sql("""
                select (select count(*) from import_batch where command_action='import')
                     + (select count(*) from connector) + (select count(*) from asset) + (select count(*) from intent)
                     + (select count(*) from expected_task) + (select count(*) from task_attempt)
                     + (select count(*) from collection_record) + (select count(*) from analysis_result)
                     + (select count(*) from recovery_fixture) + (select count(*) from metric_snapshot)
                """).query(Integer.class).single());
    }

    private void verifyImportedFields(String raw) {
        assertEquals(0,db.sql("""
                select count(*) from information_schema.columns
                where table_schema=current_schema() and column_name='source_meta'
                """).query(Integer.class).single());
        // Reconstruct the file from independent columns before any runtime rows are created.
        var projections=Map.of(
                "connectors","""
                    select id as connector_id,platform,connector_type,collection_mode,endpoint,
                           auth_mode,rate_limit_per_minute,enabled,note from connector
                    """,
                "assets","""
                    select id as asset_id,asset_type,asset_name,brand_id,brand_name,industry,
                           official_domain,reference_claim,active,tenant_id from asset
                    """,
                "intents","select id as intent_id,asset_id,intent_type,question,scenario,language from intent",
                "expected_tasks","""
                    select task_key,asset_id,brand_id,tenant_id,intent_id,platform,business_date,
                           question,due_at as analysis_due_at,priority from expected_task
                    """,
                "task_attempts","""
                    select id as attempt_id,task_key,attempt_no,state,queued_at,finished_at,
                           retry_count,error_code,worker_id,source_mode from task_attempt
                    """,
                "collection_records","""
                    select c.id as capture_id,c.task_key,t.asset_id,t.platform,t.business_date,t.intent_id,
                           t.question,c.raw_answer,c.source_url,c.source_kind,c.captured_at,c.http_status,c.payload_valid
                    from collection_record c join expected_task t using(task_key)
                    """,
                "analysis_results","""
                    select id as result_id,task_key,capture_id,model_mode,model_name,brand_mentioned,recommended,
                           sentiment,citation_urls,evidence_text,summary,risk_flags,analyzed_at,result_version
                    from analysis_result
                    """,
                "metric_snapshots","""
                    select brand_id,platform,business_date,expected_tasks,reported_completed,
                           reported_mention_rate,generated_at from metric_snapshot
                    """,
                "recovery_fixtures","""
                    select task_key,recovery_mode,raw_answer,source_url,expected_mentioned,notes from recovery_fixture
                    """);
        var root=new JsonMapper().readTree(raw);
        assertEquals(root.size(),projections.size());
        projections.forEach((section,sql)->{
            var rows=root.get(section);
            // PostgreSQL renders seconds explicitly and stores absent timestamps and rates as NULL.
            for(var row:rows) {
                for(String key:List.of("analysis_due_at","generated_at")) {
                    if(row.has(key) && row.get(key).asString().length()==16)
                        ((ObjectNode)row).put(key,row.get(key).asString()+":00");
                }
                for(String key:List.of("finished_at","reported_mention_rate")) {
                    if(row.has(key) && row.get(key).isString() && row.get(key).asString().isEmpty())
                        ((ObjectNode)row).putNull(key);
                }
            }
            assertTrue(db.sql("""
                    with expected as (select jsonb_array_elements(?::jsonb)),
                         stored as (select to_jsonb(r) from (%s) r)
                    select not exists (
                        (table expected except all table stored)
                        union all
                        (table stored except all table expected)
                    )
                    """.formatted(sql)).param(rows.toString()).query(Boolean.class).single(),section);
        });
    }

    private Command clock(String at) {
        return new Command(UUID.randomUUID(),"time","none",state().revision(),"","",at,"","","","");
    }

    private void verifySchedule() {
        assertFalse(state().busy());
        assertNull(state().scan());
        String key="B001|ChatGPT|2026-10-10";
        service.execute(clock("2026-10-10T12:00"));
        assertEquals(0,worker.pending());
        var jump=clock("2026-10-15T09:00");
        var receipt=service.execute(jump);
        assertEquals(receipt,service.execute(jump));
        assertEquals(118,worker.pending());
        assertTrue(service.detail(key).row().busy());
        assertEquals("",service.detail(key).row().problem());
        assertNull(state().scan());
        assertThrows(IllegalStateException.class,()->service.execute(clock("2026-10-15T12:00")));
        for(int i=0;i<118*3;i++){
            db.sql("update analysis_job set available_at=now() where state='queued'").update();
            worker.poll();
        }
        assertEquals(0,worker.pending());
        var detail=service.taskDetail(key);
        assertEquals("mock",detail.invocations().getLast().mode());
        assertEquals("2026-10-11T04:00",detail.row().first());
        assertEquals(detail.row().first(),detail.attempts().getLast().finished_at().toString());
        assertFalse(detail.row().past());
        assertEquals(118,state().rows().stream().filter(r->r.effective()).count());
        var scan=state().scan();
        assertEquals(26,scan.missing());
        assertEquals(5,scan.differences().size());
        var brandView=service.read("B001","","","","");
        assertEquals(brandView.rows().size(),brandView.scan().total());
        assertTrue(brandView.scan().checked()>0);
        assertTrue(brandView.scan().differences().stream().allMatch(d->d.brand().equals("B001")));
        assertNull(service.read("","","","",UUID.randomUUID().toString()).scan());
        service.execute(clock("2026-10-12T09:00"));
        assertEquals("2026-10-12T09:00",state().scan().time());
        assertEquals(108,state().scan().total());
        service.execute(clock("2026-10-11T12:00"));
        var early=state().scan();
        assertEquals("2026-10-11T12:00",early.time());
        assertEquals(72,early.total());
        assertEquals(0,early.checked());
        assertTrue(early.issues().stream().anyMatch(issue->issue.problem().equals("采集失败")));
        assertFalse(early.issues().stream().anyMatch(issue->issue.problem().equals("任务缺失")));
        service.execute(clock("2026-10-10T12:00"));
        assertTrue(service.detail(key).row().readOnly());
        service.execute(clock("2026-10-11T04:00"));
        assertEquals(0,worker.pending());
        assertTrue(service.detail(key).row().effective());
        assertNull(state().scan());
        service.execute(clock("2026-10-11T12:00"));
        assertEquals(early,state().scan());
        service.execute(clock("2026-10-15T09:00"));
        assertEquals(scan,state().scan());
        assertEquals(8,db.sql("select count(*) from audit_run").query(Integer.class).single());
        String manual=service.execute(action("inspect","","")).scanId();
        assertEquals(scan,service.read("","","","",manual).scan());
        var runs=service.executions("");
        assertEquals(9,runs.size());
        assertEquals(manual,runs.getFirst().id().toString());
        assertTrue(runs.getFirst().manual());
        assertFalse(runs.get(1).manual());
        assertEquals(2,runs.stream().filter(r->r.time().equals(scan.time())).count());
        assertTrue(runs.stream().allMatch(r->r.scan()==null));
        assertEquals(scan,service.executions(manual).getFirst().scan());
        assertEquals(early,service.executions(runs.getLast().id().toString()).getFirst().scan());
        assertThrows(NoSuchElementException.class,()->service.executions(UUID.randomUUID().toString()));
        service.execute(clock(early.time()));
        var replay=service.execute(action("inspect","","")).scanId();
        assertEquals(replay,service.executions("").getFirst().id().toString());
    }

    @Test void flow() throws Exception {
        assertFalse(state().hasData());
        verifyEmptyWorkspace();
        var raw=new org.springframework.core.io.ClassPathResource("offline/seed_all.json")
                .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        verifyImportValidation(raw);
        transactions.executeWithoutResult(tx->{
            tx.setRollbackOnly();
            var input=new JsonMapper().readTree(raw);
            ((ObjectNode)input.get("metric_snapshots").get(0)).put("generated_at","2030-06-01T11:30");
            var file=input.toString();
            var preview=service.preview(new WorkbenchService.FileRequest(file,false));
            assertEquals("",preview.error());
            assertTrue(service.confirm(new WorkbenchService.Confirmation(file,false,preview.digest(),
                    action("import","",""))).success());
            assertEquals("2026-10-15T09:00",state().at());
            assertTrue(state().moments().contains(java.time.LocalDateTime.parse("2030-06-01T11:30")));
        });
        var load=action("import","","");
        var preview=service.preview(new WorkbenchService.FileRequest("",true));
        assertEquals(144,preview.planned());
        assertEquals(preview,service.preview(new WorkbenchService.FileRequest(raw,false)));
        assertTrue(state().assets().isEmpty() && state().dates().isEmpty());
        assertFalse(state().hasData());
        var confirmation=new WorkbenchService.Confirmation("",true,preview.digest(),load);
        assertTrue(service.confirm(confirmation).success());
        assertTrue(service.confirm(confirmation).success());
        assertEquals("2026-10-15T09:00",state().at());
        verifyModeContract(confirmation);
        for (var invalid : List.of(
                "update expected_task set batch='00000000-0000-4000-8000-000000000002'",
                "update asset set brand_id='missing' where id='P004'",
                "update expected_task set intent_id='I001' where asset_id='P004'",
                "update task_attempt set state='unknown' where generation=0",
                "update task_attempt set capture_id='CAP-0017-01', capture_generation=1 where generation=0")) {
            assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                    () -> db.sql(invalid).update(), invalid);
        }
        assertTrue(state().hasData());
        assertTrue(db.sql("""
            select command_action='import' and revision=? and import_revision=revision+1
                and added_count=619 and skipped_count=0 and created_at is not null
            from import_batch where id=?
            """).params(load.revision(),load.id().toString()).query(Boolean.class).single());
        verifyImportedFields(raw);
        transactions.executeWithoutResult(tx->{
            tx.setRollbackOnly();
            service.execute(clock("2026-10-10T12:00"));
            assertEquals(0,worker.pending());
            service.execute(clock("2026-10-11T04:00"));
            assertEquals(30,worker.pending());
            var detail=service.detail("B001|ChatGPT|2026-10-10");
            assertTrue(detail.row().busy());
            assertEquals("2026-10-11T04:00",detail.attempts().getLast().queued_at().toString());
            assertNull(state().scan());
        });
        transactions.executeWithoutResult(tx->{
            tx.setRollbackOnly();
            verifySchedule();
        });
        transactions.executeWithoutResult(tx->{
            tx.setRollbackOnly();
            service.execute(clock("2026-10-10T12:00"));
            service.execute(clock("2026-10-11T12:00"));
            db.sql("update analysis_job set attempt=8,available_at=now() where state='queued'").update();
            for(int i=0;i<30;i++) worker.poll();
            assertEquals(0,worker.pending());
            var row=service.detail("B001|ChatGPT|2026-10-10").row();
            assertEquals("分析失败",row.problem());
            assertEquals("parse",row.action());
            service.execute(clock("2026-10-10T12:00"));
            service.execute(clock("2026-10-11T12:00"));
            assertEquals(0,worker.pending());
            assertTrue(state().scan().issues().stream()
                    .anyMatch(issue->issue.key().equals(row.key()) && issue.problem().equals("分析失败")));
        });
        transactions.executeWithoutResult(tx->{
            tx.setRollbackOnly();
            db.sql("update import_batch set loaded=false,generation=2 where id='offline-v1'").update();
            assertTrue(state().hasData());
            assertEquals(144,state().rows().size());
            assertEquals("P001|ChatGPT|2026-10-10",service.detail("P001|ChatGPT|2026-10-10").row().key());
            String scanId=service.execute(action("inspect","","")).scanId();
            assertEquals(144,service.read("","","","",scanId).scan().total());
            long revision=state().revision();
            service.confirm(new WorkbenchService.Confirmation("",true,preview.digest(),action("import","","")));
            assertEquals(revision,state().revision());
        });
        var outside=new Command(UUID.randomUUID(),"inspect","none",state().revision(),"","","","","","2026-10-20","2026-10-20");
        var fullId=service.execute(outside).scanId();
        assertEquals(144,service.read("","","","",fullId).scan().total());
        assertEquals(0,service.read("","","2026-10-20","2026-10-20","").scan().total());
        var rows=state().rows();
        var missing=rows.stream().filter(r->r.action().equals("collect")).findFirst().orElseThrow();
        var data=monitoring.history(missing.key());
        var withoutFixtures=new com.japhy.demo.monitoring.Catalog.Data(data.tasks(),data.attempts(),data.captures(),Set.of());
        var task=data.tasks().stream().filter(t->t.task_key().equals(missing.key())).findFirst().orElseThrow();
        var unavailable=com.japhy.demo.audit.Review.detail(task,withoutFixtures,List.of(),monitoring.batch(false).at()).row();
        assertTrue(unavailable.action().isEmpty());
        assertTrue(unavailable.warnings().contains("缺少离线补采样本"));
        assertEquals(144,rows.size());
        assertEquals(132,rows.stream().filter(r->r.attempts()>0).count());
        assertEquals(126,rows.stream().filter(r->r.executed()).count());
        assertEquals(118,rows.stream().filter(r->r.collected()).count());
        assertEquals(101,rows.stream().filter(r->r.analyzed()).count());
        assertEquals(100,rows.stream().filter(r->r.effective()).count());
        assertEquals(68,rows.stream().filter(r->r.mentioned()).count());
        assertEquals(48,rows.stream().filter(r->r.recommended()).count());
        assertEquals(20,rows.stream().filter(r->r.action().equals("collect")).count());
        assertEquals(12,rows.stream().filter(r->r.action().equals("retry")).count());
        assertEquals(12,rows.stream().filter(r->r.action().equals("parse")&&!r.effective()).count());
        assertEquals(72,service.read("","","2026-10-11","2026-10-12","").rows().size());
        assertEquals(36,service.read("","","2026-10-11","2026-10-11","").rows().size());
        assertEquals(36,service.read("","","2026-10-13","","").rows().size());
        assertEquals(36,service.read("","","","2026-10-10","").rows().size());
        assertTrue(service.read("","","2026-10-14","","").rows().isEmpty());
        assertTrue(service.read("","","","2026-10-09","").rows().isEmpty());
        assertTrue(service.read("","","2026-09-01","2026-09-30","").rows().isEmpty());
        assertEquals(144,service.read("","","2026-09-01","2026-11-01","").rows().size());
        var range=new Command(UUID.randomUUID(),"inspect","none",state().revision(),"","","","","","2026-10-11","2026-10-12");
        var rangeId=service.execute(range).scanId();
        var summary=service.read("","","2026-10-11","2026-10-12",rangeId).scan();
        assertEquals(72,summary.total());
        assertEquals(18,summary.checked());
        // A pre-existing partial scan can still be opened by its original link, never as the latest full scan.
        var partial=UUID.randomUUID();
        var days=new com.japhy.demo.audit.Review.Scope("","",java.time.LocalDate.parse(range.from()),
                java.time.LocalDate.parse(range.to()));
        inspections.record(partial,monitoring.batch(false),days,summary);
        assertEquals(summary,service.read("","",range.from(),range.to(),partial.toString()).scan());
        assertNull(service.read("","","","",partial.toString()).scan());
        assertEquals(144,state().scan().total());
        assertEquals(108,service.read("","","2026-10-10","2026-10-12",rangeId).scan().total());
        assertEquals(144,state().scan().total());
        var product=service.read("P004","ChatGPT","2026-10-10","2026-10-10","").scan();
        assertEquals(1,product.total());
        assertEquals(0,product.checked());
        assertEquals(1,product.missing());
        assertEquals("P004|ChatGPT|2026-10-10",product.issues().getFirst().key());
        assertThrows(IllegalArgumentException.class,()->service.read("","","2026-10-12","2026-10-11",""));
        assertEquals(0,service.detail("P001|ChatGPT|2026-10-10").row().attempts());
        assertEquals(2,service.detail("P007|ChatGPT|2026-10-10").row().version());
        String scan=service.execute(action("inspect","","")).scanId();
        var report=service.read("","","","",scan).scan();
        assertEquals(44,report.missing());
        verifyLateImport(report);
        verifyCorrections(report);
        assertEquals(report,service.read("","","","",scan).scan());
        assertEquals(5,report.differences().size());
        assertEquals(8,report.duplicates());
        assertEquals(4,report.evidence());
        assertEquals(2,report.citations());
        assertEquals(7,brand());
        assertThrows(NoSuchElementException.class,()->service.execute(action("parse","B002|Gemini|2026-10-10","CAP-0018-01")));
        run("parse","B002|Gemini|2026-10-10","CAP-0017-01");
        var recovered=service.taskDetail("B002|Gemini|2026-10-10");
        assertEquals("ATT-0017-02",recovered.attempts().getLast().attempt_code());
        assertEquals(1,recovered.invocations().size());
        assertEquals("mock",recovered.invocations().getFirst().mode());
        assertEquals(recovered.attempts().getLast().attempt_id(),recovered.invocations().getFirst().attemptId());
        assertEquals(8,brand());
        run("collect","P004|ChatGPT|2026-10-10","");
        assertEquals(9,brand());
        var afterRecovery=service.read("","","","",scan);
        assertEquals(42,afterRecovery.rows().stream().filter(r->!r.problem().isEmpty()).count());
        assertEquals(report,afterRecovery.scan());
        assertEquals(44,report.issues().stream().filter(issue->!issue.problem().isEmpty()).count());
        assertTrue(report.issues().stream().anyMatch(issue->issue.key().equals("P004|ChatGPT|2026-10-10")
                && issue.problem().equals("采集失败") && issue.attemptIds().equals(List.of("ATT-0006-01"))));
        assertEquals(product,service.read("P004","ChatGPT","2026-10-10","2026-10-10","").scan());
        var currentScan=service.execute(action("inspect","","")).scanId();
        assertEquals(42,service.read("","","","",currentScan).scan().missing());
        assertEquals(42,state().scan().missing());
        assertEquals(0,service.read("P004","ChatGPT","2026-10-10","2026-10-10","").scan().missing());
        assertEquals(product,service.read("P004","ChatGPT","2026-10-10","2026-10-10",scan).scan());
        assertEquals(5,service.read("","","","",scan).scan().differences().size());
        String key="P004|Gemini|2026-10-10";
        service.execute(action("parse",key,"CAP-0018-01"));
        db.sql("update analysis_job set attempt=8,available_at=now() where state='queued'").update();
        worker.poll();
        assertFalse(service.detail(key).row().busy());
        assertEquals(1,service.detail(key).row().version());
        verifyConcurrentLease(key);
        assertEquals(2,service.detail(key).row().version());
        assertEquals(9,brand());
        run("retry","P006|ChatGPT|2026-10-10","");
        assertEquals(10,brand());
        service.execute(new Command(UUID.randomUUID(),"time","none",state().revision(),"","","2026-10-12T12:00","","","",""));
        assertEquals(7,brand());
        assertTrue(service.detail(key).row().readOnly());
        assertEquals(1,service.detail(key).row().version());
        assertTrue(service.taskDetail(key).invocations().isEmpty());
        assertEquals(28,service.read("","","2026-10-11","2026-10-11","").rows().stream().filter(r->r.effective()).count());
        assertThrows(IllegalStateException.class,()->service.execute(action("parse",key,"CAP-0018-01")));
        var client=HttpClient.newHttpClient();
        var request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/workbench"))
                .timeout(Duration.ofSeconds(5));
        assertEquals(403,client.send(request.build(),HttpResponse.BodyHandlers.ofString()).statusCode());
        var response=client.send(request.header("X-Local-Client","workbench").build(),HttpResponse.BodyHandlers.ofString());
        assertEquals(200,response.statusCode());
        assertFalse(response.body().contains("raw_answer"));
        var snapshot=new JsonMapper().readTree(response.body()).get("data");
        assertTrue(snapshot.get("hasData").asBoolean());
        assertFalse(snapshot.has("canReset"));
        assertFalse(snapshot.has("loaded"));
        assertEquals(403,client.send(request.header("Origin","https://invalid.example").build(),HttpResponse.BodyHandlers.ofString()).statusCode());
        verifyPost(client);
        assertThrows(IllegalArgumentException.class,()->service.execute(action("reset","","")));
        assertTrue(state().hasData());
        verifyMerge(raw);
    }

    private void verifyLateImport(com.japhy.demo.audit.Review.Scan original) {
        transactions.executeWithoutResult(tx->{
            tx.setRollbackOnly();
            // Introduce a new task and a newer valid answer for an already reported brand and day.
            var d=monitoring.upload("",true).input();
            var key="P007|ChatGPT|2026-10-10";
            var task=d.expected_tasks().stream().filter(t->t.task_key().equals(key)).findFirst().orElseThrow();
            var brand=d.assets().stream().filter(a->a.asset_id().equals(task.brand_id())).findFirst().orElseThrow();
            var product=new Asset("P_NEW","后补产品",brand.asset_id(),brand.brand_name(),brand.official_domain(),brand.tenant_id(),true);
            var intent=new Intent("I_NEW",product.asset_id(),"后补问题","信息查询","后补");
            var late=new Task("P_NEW|ChatGPT|2026-10-10",product.asset_id(),brand.asset_id(),brand.tenant_id(),
                    intent.intent_id(),task.platform(),task.business_date(),intent.question(),task.analysis_due_at());
            var cap=d.collection_records().stream().filter(c->c.capture_id().equals("CAP-0010-02")).findFirst().orElseThrow();
            long large=Integer.MAX_VALUE-1L;
            var next=new Result("late-analysis",key,cap.capture_id(),"seed_mock",false,false,List.of(),
                    cap.raw_answer().substring(0,4),"更晚导入的有效分析",List.of(),cap.captured_at().plusMinutes(10),large);
            var input=new Input(d.connectors().stream().filter(c->c.platform().equals(task.platform())).toList(),
                    List.of(product,brand,d.assets().stream().filter(a->a.asset_id().equals(task.asset_id())).findFirst().orElseThrow()),
                    List.of(intent,d.intents().stream().filter(i->i.asset_id().equals(brand.asset_id())).findFirst().orElseThrow(),
                            d.intents().stream().filter(i->i.asset_id().equals(task.asset_id())).findFirst().orElseThrow()),
                    List.of(late,task,d.expected_tasks().stream().filter(t->t.task_key().equals("B003|ChatGPT|2026-10-10"))
                            .findFirst().orElseThrow()),List.of(),List.of(cap),List.of(next),List.of(),List.of());
            // Restore source fields omitted by the public DTOs so duplicate parents match the import.
            var json=new JsonMapper();
            var payload=json.readTree(json.writeValueAsString(input));
            ((tools.jackson.databind.node.ArrayNode)payload.get("task_attempts")).add(json.valueToTree(Map.of(
                    "attempt_id","late-attempt","task_key",key,"attempt_no",large,"state","completed",
                    "queued_at",cap.captured_at(),"finished_at",next.analyzed_at(),"error_code","")));
            Map.of("connectors","connector_id","assets","asset_id","intents","intent_id",
                    "expected_tasks","task_key","collection_records","capture_id").forEach((section,id)->{
                for(var row:payload.get(section)) {
                    d.meta(section,row.get(id).asString()).forEach((k,v)->((ObjectNode)row).set(k,json.valueToTree(v)));
                }
            });
            var file=payload.toString();
            var preview=service.preview(new WorkbenchService.FileRequest(file,false));
            assertEquals("",preview.error());
            assertEquals(5,preview.added());
            var command=action("import","","");
            assertTrue(service.confirm(new WorkbenchService.Confirmation(file,false,preview.digest(),command)).success());
            assertEquals(original,state().scan());
            assertEquals(large,service.detail(key).row().version());
            var id=service.execute(action("inspect","","")).scanId();
            var updated=service.read("","","","",id).scan();
            assertEquals(145,updated.total());
            assertEquals(145L,db.sql("select task_no from expected_task where task_key=?")
                    .param(late.task_key()).query(Long.class).single());
            assertEquals(original.differences(),updated.differences());
            run("parse",key,cap.capture_id());
            run("parse",key,cap.capture_id());
            assertEquals(large+2,service.detail(key).row().version());
            assertEquals(large+2,service.detail(key).attempts().getLast().attempt_no());
            assertEquals("ATT-0010-"+(large+2),service.detail(key).attempts().getLast().attempt_code());
            assertFalse(state().busy());
        });
    }

    private void verifyMerge(String raw) {
        var json=new JsonMapper();
        long revision=state().revision();
        var duplicate=service.preview(new WorkbenchService.FileRequest(raw,false));
        assertEquals("",duplicate.error());
        assertEquals(0,duplicate.added());
        assertEquals(619,duplicate.skipped().size());
        assertTrue(duplicate.skipped().stream().allMatch(row -> row.reason().equals("已有相同记录")));
        var noChange=action("import","","");
        assertTrue(service.confirm(new WorkbenchService.Confirmation(raw,false,duplicate.digest(),noChange)).success());
        assertEquals(revision,state().revision());
        assertTrue(db.sql("""
                select added_count=0 and skipped_count=619 and import_revision is null
                from import_batch where id=?
                """).param(noChange.id().toString()).query(Boolean.class).single());
        assertTrue(db.sql("""
                select count(*)>0 and bool_and(model_name is not distinct from 'offline-mock')
                from analysis_result where generation>0
                """).query(Boolean.class).single());
        assertTrue(db.sql("""
                select bool_and(sample is null and finished_at is not null and request_key='operation:' || operation)
                  from analysis_job where operation is not null
                """).query(Boolean.class).single());
        var root=json.readTree(raw);
        var results=(tools.jackson.databind.node.ArrayNode)root.get("analysis_results");
        var first=(ObjectNode)results.get(0);
        var model=first.get("model_name").asString();
        first.put("model_name","different-model");
        var conflict=service.preview(new WorkbenchService.FileRequest(json.writeValueAsString(root),false));
        assertTrue(conflict.skipped().stream().anyMatch(i->i.key().equals(first.get("result_id").asString())
                && i.reason().contains("不同")));
        first.put("model_name",model);
        var analyzed=first.get("analyzed_at").asString();
        first.put("model_mode","live");
        assertTrue(service.preview(new WorkbenchService.FileRequest(json.writeValueAsString(root),false))
                .error().contains("seed_mock"));
        first.put("model_mode","seed_mock").put("analyzed_at","2020-01-01T09:00");
        assertTrue(service.preview(new WorkbenchService.FileRequest(json.writeValueAsString(root),false))
                .error().contains("早于采集"));
        first.put("analyzed_at",analyzed);
        var next=first.deepCopy();
        next.put("result_id","new-analysis").put("result_version",50);
        results.add(next);
        ((ObjectNode)root.get("collection_records").get(0)).put("raw_answer","修改原文");
        String file=json.writeValueAsString(root);
        var preview=service.preview(new WorkbenchService.FileRequest(file,false));
        assertEquals("",preview.error());
        assertEquals(1,preview.added());
        assertEquals(revision,state().revision());
        assertTrue(preview.skipped().stream().anyMatch(i->i.key().equals("CAP-0001-01") && i.reason().contains("不同")));
        var command=action("import","","");
        var confirm=new WorkbenchService.Confirmation(file,false,preview.digest(),command);
        assertThrows(IllegalArgumentException.class,()->service.confirm(
                new WorkbenchService.Confirmation(raw,false,preview.digest(),command)));
        assertTrue(service.confirm(confirm).success());
        assertEquals(service.operation(command.id()),service.confirm(confirm));
        assertEquals(107,state().analyses());
        assertEquals("证据不符",db.sql("select problem from analysis_result where id='new-analysis'").query(String.class).single());
        assertThrows(IllegalStateException.class,()->service.confirm(new WorkbenchService.Confirmation(file,false,
            preview.digest(),new Command(UUID.randomUUID(),"import","none",revision,"","","","","","",""))));
        assertFalse(service.preview(new WorkbenchService.FileRequest("{}",false)).error().isEmpty());
        assertThrows(IllegalArgumentException.class,()->service.execute(command));
    }

    private void verifyConcurrentLease(String key) throws Exception {
        var command=action("parse",key,"CAP-0018-01");
        try (var pool=Executors.newFixedThreadPool(2)) {
            var a=pool.submit(()->service.execute(command));
            var b=pool.submit(()->service.execute(command));
            assertEquals(a.get(),b.get());
        }
        assertEquals(3,service.detail(key).row().attempts());
        assertThrows(IllegalStateException.class,()->monitoring.changeClock(monitoring.batch(false).at()));
        var lease=jobs.claim().orElseThrow();
        UUID job=db.sql("select id from analysis_job where operation=?").param(lease.operation()).query(UUID.class).single();
        assertEquals(1,worker.pending());
        db.sql("update analysis_job set available_at=now() where id=?").param(job).update();
        var renewed=jobs.claim().orElseThrow();
        assertThrows(IllegalStateException.class,()->transactions.executeWithoutResult(tx->{
            monitoring.finish(lease.operation(),"LATE","无效",null);
            jobs.release(lease,"failed",null);
        }));
        assertTrue(service.detail(key).row().busy());
        jobs.release(renewed,"queued",null);
        for(int i=0;i<3;i++) {
            db.sql("update analysis_job set available_at=now() where id=?").param(job).update();
            worker.poll();
        }
    }

    private void verifyCorrections(com.japhy.demo.audit.Review.Scan scan) throws Exception {
        var json=new JsonMapper();
        try (var client=HttpClient.newHttpClient()) {
            var request=json.createObjectNode().put("action","detail").put("preview","");
            var key=request.putObject("key");
            for (var diff:scan.differences()) {
                key.put("brand",diff.brand()).put("platform",diff.platform()).put("day",diff.day()).put("at",diff.at());
                var response=post(client,"reports",request.toString());
                assertEquals(200,response.statusCode(),response.body());
                var detail=json.readTree(response.body()).get("data");
                assertEquals(json.valueToTree(diff),detail.get("difference"));
                assertEquals("",detail.get("preview").asString());
                assertEquals(0,detail.get("history").size());
                assertTrue(detail.get("entries").size()>=diff.actualExpected());
            }
            var diff=scan.differences().getFirst();
            key.put("brand",diff.brand()).put("platform",diff.platform()).put("day",diff.day()).put("at","2099-01-01T00:00");
            assertEquals(404,post(client,"reports",request.toString()).statusCode());
            key.put("at",diff.at());
            request.put("action","recalculate");
            var preview=json.readTree(post(client,"reports",request.toString()).body()).get("data");
            assertEquals(6,preview.get("entries").size());
            var token=preview.get("preview").asString();
            assertEquals(64,token.length());
            request.put("action","confirm").put("preview",token).put("reason","伪造依据");
            assertEquals(400,post(client,"reports",request.toString()).statusCode());
            request.remove("reason");
            request.put("preview","0".repeat(64));
            assertEquals(409,post(client,"reports",request.toString()).statusCode());
            assertEquals(0,db.sql("select count(*) from report_correction").query(Integer.class).single());
            request.put("preview",token);
            var body=request.toString();
            try (var pool=Executors.newFixedThreadPool(2)) {
                var other=pool.submit(()->post(client,"reports",body));
                var response=post(client,"reports",body);
                assertEquals(200,response.statusCode(),response.body());
                var saved=json.readTree(response.body()).get("data");
                assertEquals(saved,json.readTree(other.get().body()).get("data"));
                assertEquals(1,saved.get("history").size());
                assertEquals(json.valueToTree(diff),saved.get("history").get(0).get("difference"));
                assertEquals("按快照生成时的有效明细重新计算",saved.get("history").get(0).get("reason").asString());
            }
            request.put("preview","0".repeat(64));
            assertEquals(409,post(client,"reports",request.toString()).statusCode());
            request.put("action","detail").put("preview","");
            assertEquals(1,json.readTree(post(client,"reports",request.toString()).body()).at("/data/history").size());
            assertEquals(6,db.sql("select jsonb_array_length(evidence) from report_correction").query(Integer.class).single());
        }
    }

    private HttpResponse<String> post(HttpClient client,String path,String body) throws Exception {
        var request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/workbench/"+path))
                .timeout(Duration.ofSeconds(5)).header("Content-Type","application/json")
                .header("X-Local-Client","workbench").header("X-Request-ID","mode-check")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build();
        var response=client.send(request,HttpResponse.BodyHandlers.ofString());
        assertEquals("mode-check",response.headers().firstValue("X-Request-ID").orElseThrow());
        return response;
    }

    private void verifyModeContract(WorkbenchService.Confirmation confirmation) throws Exception {
        var json=new JsonMapper();
        String key="B002|Gemini|2026-10-10", capture="CAP-0017-01";
        var before=service.detail(key);
        var command=action("parse",key,capture);
        try(var client=HttpClient.newHttpClient()) {
            var request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+
                    "/api/v1/workbench/detail?task="+URLEncoder.encode(key,java.nio.charset.StandardCharsets.UTF_8)))
                    .header("X-Local-Client","workbench").timeout(Duration.ofSeconds(5)).build();
            var response=client.send(request,HttpResponse.BodyHandlers.ofString());
            assertEquals(200,response.statusCode());
            var data=json.readTree(response.body()).get("data");
            assertEquals("ATT-0017-01",data.get("attempts").get(0).get("attempt_code").asString());
            assertEquals(before.captures().size(),data.get("liveOptions").size());
            var option=data.get("liveOptions").get(0);
            assertEquals(capture,option.get("captureId").asString());
            assertFalse(option.get("allowed").asBoolean());
            assertFalse(option.get("reason").asString().isBlank());
            assertTrue(data.get("invocations").isArray());
            assertEquals(0,data.get("invocations").size());

            var body=(ObjectNode)json.readTree(json.writeValueAsString(command));
            body.remove("analysisMode");
            assertEquals(400,post(client,"commands",body.toString()).statusCode());
            body.put("analysisMode",1);
            assertEquals(400,post(client,"commands",body.toString()).statusCode());
            body.put("analysisMode","none");
            assertEquals(400,post(client,"commands",body.toString()).statusCode());
            body.put("analysisMode","live").put("fail",true);
            assertEquals(400,post(client,"commands",body.toString()).statusCode());
            body.put("fail",false);
            assertEquals(400,post(client,"commands",body.toString()).statusCode());
            body.remove("fail");
            for(String action:List.of("check","time","inspect","collect","retry")){
                body.put("action",action);
                assertEquals(400,post(client,"commands",body.toString()).statusCode());
            }
            body.put("action","parse");
            var denied=post(client,"commands",body.toString());
            assertEquals(403,denied.statusCode());
            assertEquals(json.readTree("""
                    {"requestId":"mode-check","code":"LIVE_NOT_ALLOWED"}
                    """),json.readTree(denied.body()));
            assertEquals(before,service.detail(key));
            assertThrows(NoSuchElementException.class,()->service.operation(command.id()));
            assertFalse(state().busy());

            // A stored receipt may be replayed only after checking the nested mode.
            var upload=json.readTree(json.writeValueAsString(confirmation));
            var nested=(ObjectNode)upload.get("command");
            assertEquals(200,post(client,"imports/confirm",upload.toString()).statusCode());
            for(boolean retired:List.of(false,true)) {
                nested.put("fail",retired);
                assertEquals(400,post(client,"imports/confirm",upload.toString()).statusCode());
            }
            nested.remove("fail");
            nested.remove("analysisMode");
            assertEquals(400,post(client,"imports/confirm",upload.toString()).statusCode());
            nested.put("analysisMode","mock");
            assertEquals(400,post(client,"imports/confirm",upload.toString()).statusCode());
        }
    }

    private void verifyPost(HttpClient client) throws Exception {
        var command=action("inspect","","");
        assertEquals(400,post(client,"commands",new JsonMapper().writeValueAsString(action("check","",""))).statusCode());
        String json=new JsonMapper().writeValueAsString(command);
        var req=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/workbench/commands"))
                .header("Content-Type","application/json").header("X-Local-Client","workbench")
                .header("X-Request-ID","demo-post");
        var good=client.send(req.POST(HttpRequest.BodyPublishers.ofString(json)).build(),HttpResponse.BodyHandlers.ofString());
        assertEquals(200,good.statusCode(),good.body());
        String base="http://127.0.0.1:"+port+"/api/v1/workbench/operations?id=";
        for(String id:List.of(command.id().toString(),UUID.randomUUID().toString(),"1-1-1-1-1","")) {
            var lookup=HttpRequest.newBuilder(URI.create(base+id)).header("X-Local-Client","workbench")
                    .header("X-Request-ID","demo-post").build();
            var ack=client.send(lookup,HttpResponse.BodyHandlers.ofString());
            if(id.equals(command.id().toString())) {
                assertEquals(200,ack.statusCode());
                assertEquals(new JsonMapper().readTree(good.body()),new JsonMapper().readTree(ack.body()));
            } else assertEquals(id.length()==36?404:400,ack.statusCode());
        }
        for(String body:List.of("{","{}","null",json.replace("\"inspect\"","1"),
                json.replaceFirst("\\{","{\"unexpected\":\"private-value\","))) {
            var bad=client.send(req.POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
            assertEquals(400,bad.statusCode(),body);
            assertEquals("demo-post",bad.headers().firstValue("X-Request-ID").orElseThrow());
            assertFalse(bad.body().contains("private-value"));
        }
    }
}
