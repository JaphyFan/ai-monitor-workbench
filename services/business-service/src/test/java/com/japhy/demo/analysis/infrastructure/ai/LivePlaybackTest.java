package com.japhy.demo.analysis.infrastructure.ai;

import static org.junit.jupiter.api.Assertions.*;
import com.japhy.demo.analysis.Playback;
import com.japhy.demo.analysis.application.*;
import com.japhy.demo.workbench.application.WorkbenchService;
import com.japhy.demo.workbench.application.WorkbenchService.Command;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.*;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
        "monitor.worker=false","monitor.ai.live-enabled=true","monitor.ai.protocol=chat-completions",
        "monitor.ai.model=sample-alias",
        "monitor.ai.api-key=","monitor.ai.token-parameter=max_tokens",
        "monitor.ai.response-format=json_schema","monitor.ai.execution.max-output-tokens=5000",
        "monitor.ai.execution.request-timeout=60s","monitor.ai.execution.connect-timeout=3s"})
class LivePlaybackTest {
    static final PostgreSQLContainer PG = new PostgreSQLContainer(
            "postgres@sha256:1b1eb5b6a5814539681da4115da7c68dba070af277f94e0a771b05d3b2ff4b3a");
    static final String TASK="B002|Gemini|2026-10-10", CAPTURE="CAP-0017-01";
    static final JsonMapper JSON = JsonMapper.builder().build();
    static final AtomicInteger CALLS = new AtomicInteger();
    static final String OUTPUT = """
        {"summary":"供比较，未明确推荐","brand_mentioned":true,"recommended":false,
        "evidence_text":"伏能电池在该场景中值得进一步比较。","citation_urls":[],"risk_flags":[]}""";
    static volatile String response = OUTPUT;
    static HttpServer recorder;

    @AfterAll static void stop() {
        if (recorder!=null) recorder.stop(0);
        PG.stop();
    }

    @DynamicPropertySource static void configure(DynamicPropertyRegistry props) throws IOException {
        recorder = HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        recorder.createContext("/v1/chat/completions", exchange -> {
            try (exchange) {
                CALLS.incrementAndGet();
                var request = JSON.readTree(exchange.getRequestBody());
                if (exchange.getRequestHeaders().containsKey("Authorization")
                        || !request.path("messages").get(1).path("content").asString().contains("离线导入样本")
                        || request.path("max_tokens").asInt()!=5000 || request.path("messages").size()!=2) {
                    exchange.sendResponseHeaders(400,-1);
                    return;
                }
                byte[] bytes = """
                    {"id":"sample","object":"chat.completion","created":1234,"model":"served-model",
                    "choices":[{"index":0,"finish_reason":"stop","message":{"role":"assistant","content":%s}}],
                    "usage":{"prompt_tokens":123,"completion_tokens":42,"total_tokens":165}}"""
                        .formatted(JSON.writeValueAsString(response)).getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type","application/json");
                exchange.sendResponseHeaders(200,bytes.length);
                exchange.getResponseBody().write(bytes);
            }
        });
        recorder.start();
        PG.start();
        props.add("spring.datasource.url",PG::getJdbcUrl);
        props.add("spring.datasource.username",PG::getUsername);
        props.add("spring.datasource.password",PG::getPassword);
        props.add("monitor.ai.base-url",()->"http://127.0.0.1:"+recorder.getAddress().getPort()+"/v1");
    }

    @Autowired WorkbenchService workbench;
    @Autowired ReplayService worker;
    @Autowired WorkPort jobs;
    @Autowired Playback playback;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate tx;
    @LocalServerPort int port;

    private WorkbenchService.Snapshot state() { return workbench.read("","","","",""); }
    private Command parse() {
        return new Command(UUID.randomUUID(),"parse","live",state().revision(),TASK,CAPTURE,"","","","","");
    }
    private void drainOne() {
        db.sql("update analysis_job set available_at=clock_timestamp() where state='queued'").update();
        worker.poll();
    }
    private HttpResponse<String> submit(Command command) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/workbench/commands"))
                .header("Content-Type","application/json").header("X-Local-Client","workbench")
                .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(command))).build();
        try (var http=HttpClient.newHttpClient()) {
            return http.send(request,HttpResponse.BodyHandlers.ofString());
        }
    }
    private long effective() { return state().rows().stream().filter(row->row.effective()).count(); }

    @Test void explicitLiveParseUsesSelectedImportOnceAndNeverReplaysAfterTakeover() throws Exception {
        var sample = JSON.readTree(new org.springframework.core.io.ClassPathResource(
                "offline/seed_all.json").getContentAsByteArray());
        for (var c : sample.get("collection_records")) {
            if (CAPTURE.equals(c.get("capture_id").asString()))
                ((tools.jackson.databind.node.ObjectNode)c).put("raw_answer",c.get("raw_answer").asString()+"离线导入样本");
        }
        String file = JSON.writeValueAsString(sample);
        var preview = workbench.preview(new WorkbenchService.FileRequest(file,false));
        var load = new Command(UUID.randomUUID(),"import","none",state().revision(),"","","","","","","");
        workbench.confirm(new WorkbenchService.Confirmation(file,false,preview.digest(),load));
        assertEquals(100,effective());
        assertEquals("configured",playback.status().liveState());
        assertNull(playback.status().liveIssue());
        assertTrue(workbench.taskDetail(TASK).liveOptions().getFirst().allowed());

        String source = workbench.detail(TASK).captures().getFirst().source_url();
        db.sql("update collection_record set source_url=? where id=?")
                .params("https://user@example.invalid/record",CAPTURE).update();
        assertFalse(workbench.taskDetail(TASK).liveOptions().getFirst().allowed());
        assertEquals(403,submit(parse()).statusCode());
        db.sql("update collection_record set source_url=? where id=?").params(source,CAPTURE).update();

        // Reconfiguring an endpoint or changing an input cannot redirect a queued parse.
        for (var field : java.util.List.of("target_config_id","input_digest")) {
            var first = parse();
            assertEquals(200,submit(first).statusCode());
            drainOne();
            db.sql("update analysis_invocation set "+field+"='changed' where operation_id=?")
                    .param(first.id().toString()).update();
            drainOne();
            assertEquals("LIVE_NOT_ALLOWED",workbench.detail(TASK).attempts().getLast().error_code());
            assertFalse(state().busy());
            assertEquals(0,CALLS.get());
        }

        assertFalse(workbench.detail(TASK).captures().getFirst().raw_answer().contains(source));
        response=OUTPUT.replace("\"citation_urls\":[]","\"citation_urls\":["+JSON.writeValueAsString(source)+"]");
        var same = parse();
        assertEquals(200,submit(same).statusCode());
        assertEquals(200,submit(same).statusCode());
        drainOne();
        drainOne();
        assertEquals("validating",workbench.detail(TASK).row().state());
        assertEquals("configured",playback.status().liveState());
        assertEquals(1,CALLS.get());
        assertEquals(100,effective());
        // Simulate a worker losing its lease after the draft was persisted.
        db.sql("update analysis_job set available_at=now() where state='queued'").update();
        jobs.claim().orElseThrow();
        db.sql("update analysis_job set available_at=now() where state='running'").update();
        worker.poll();
        assertEquals(101,effective());
        assertEquals(1,CALLS.get());
        var detail=workbench.taskDetail(TASK);
        assertEquals(2,detail.versions().size());
        assertFalse(detail.versions().getFirst().problem().isEmpty());
        var v2=detail.versions().getLast().value();
        assertEquals("live",v2.model_mode());
        assertTrue(v2.brand_mentioned());
        assertFalse(v2.recommended());
        assertEquals(java.util.List.of(source),v2.citation_urls());
        assertEquals("served-model",detail.invocations().getLast().model());
        assertTrue(db.sql("""
                select exists(select from analysis_invocation i join task_attempt a on a.id=i.operation_id
                  join analysis_result r on r.result_version=a.result_version and r.task_key=a.task_key
                    and r.generation=a.generation
                  where operation_id=? and i.draft is null and prompt_version='answer-analysis/v5'
                    and i.output_tokens=42 and i.response_format='json_schema' and r.rule_version=4)
                """).param(same.id().toString()).query(Boolean.class).single());
        assertEquals(200,submit(same).statusCode());
        assertEquals(409,submit(new Command(same.id(),"parse","mock",same.revision(),TASK,CAPTURE,"","","","","")).statusCode());

        response=OUTPUT.replace("\"citation_urls\":[]","\"citation_urls\":[\"https://voltica.example/reference/b002/other\"]");
        assertEquals(200,submit(parse()).statusCode());
        drainOne(); drainOne(); drainOne();
        assertEquals("引用不匹配",workbench.detail(TASK).versions().getLast().problem());
        assertEquals(101,effective());
        assertEquals(2,CALLS.get());

        // An ambiguous draft completes processing without replacing V2.
        response=OUTPUT.replace("\"risk_flags\":[]","\"risk_flags\":[\"review_required\"]");
        assertEquals(200,submit(parse()).statusCode());
        drainOne(); drainOne(); drainOne();
        var reviewed = workbench.detail(TASK);
        assertEquals("待复核",reviewed.versions().getLast().problem());
        assertEquals("待复核",reviewed.attempts().getLast().after_state());
        assertEquals("completed",reviewed.attempts().getLast().state());
        assertEquals(2,reviewed.row().version());
        assertFalse(reviewed.row().recommended());

        workbench.execute(parse());
        drainOne();
        db.sql("update analysis_job set available_at=now() where state='queued'").update();
        var lease=jobs.claim().orElseThrow();
        tx.executeWithoutResult(t -> jobs.reserve(lease,Duration.ofSeconds(60)));
        assertTrue(jobs.maySend(lease,Duration.ofSeconds(60)));
        assertFalse(jobs.maySend(lease,Duration.ofSeconds(91)));
        db.sql("update analysis_job set available_at=now(),attempt=10 where state='running'").update();
        assertThrows(IllegalStateException.class,()->tx.executeWithoutResult(t->jobs.reserve(lease,Duration.ofSeconds(60))));
        worker.poll();
        assertEquals("OUTCOME_UNKNOWN",workbench.detail(TASK).attempts().getLast().error_code());
        assertEquals("configured",playback.status().liveState());
        assertFalse(state().busy());
        assertEquals(101,effective());
        assertEquals(3,CALLS.get());
    }
}
