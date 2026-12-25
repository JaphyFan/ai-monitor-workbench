package com.japhy.demo.analysis.infrastructure.ai;

import static org.junit.jupiter.api.Assertions.*;
import com.japhy.demo.analysis.Playback;
import com.japhy.demo.analysis.application.*;
import com.japhy.demo.monitoring.Monitoring;
import com.japhy.demo.workbench.application.WorkbenchService;
import com.japhy.demo.workbench.application.WorkbenchService.Command;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.*;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
        "monitor.worker=false","monitor.ai.live-enabled=true","monitor.ai.protocol=loopback-test",
        "monitor.ai.base-url=https://gateway.invalid/v1","monitor.ai.model=sample-alias",
        "monitor.ai.api-key=test-only","monitor.ai.token-parameter=max_tokens",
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
    @TempDir static Path dir;
    static HttpServer recorder;

    @TestConfiguration(proxyBeanMethods=false)
    static class Loopback {
        @Bean AiProtocolAdapter loopbackAdapter() throws IOException {
            recorder = HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
            recorder.createContext("/v1/chat/completions", exchange -> {
                try (exchange) {
                    CALLS.incrementAndGet();
                    var request = JSON.readTree(exchange.getRequestBody());
                    if (request.path("max_tokens").asInt()!=5000 || request.path("messages").size()!=2) {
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
            return new AiProtocolAdapter() {
                public String protocol() { return "loopback-test"; }
                public ChatModel create(AiModelProperties p,String schema) {
                    String url="http://127.0.0.1:"+recorder.getAddress().getPort()+"/v1";
                    return new ChatCompletionsAdapter().create(new AiModelProperties(protocol(),url,p.model(),
                            "test-only",p.responseFormat(),p.tokenParameter(),p.connectTimeout(),p.requestTimeout(),
                            p.maxOutputTokens()),schema);
                }
            };
        }
    }

    @AfterAll static void stop() {
        if (recorder!=null) recorder.stop(0);
        PG.stop();
    }

    @DynamicPropertySource static void configure(DynamicPropertyRegistry props) {
        PG.start();
        props.add("spring.datasource.url",PG::getJdbcUrl);
        props.add("spring.datasource.username",PG::getUsername);
        props.add("spring.datasource.password",PG::getPassword);
        props.add("monitor.ai.authorization-file",()->dir.resolve("grant.json").toString());
    }

    @Autowired WorkbenchService workbench;
    @Autowired ReplayService worker;
    @MockitoSpyBean WorkPort jobs;
    @Autowired Playback playback;
    @Autowired Monitoring monitoring;
    @Autowired LiveProvider live;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate tx;
    @LocalServerPort int port;

    private WorkbenchService.Snapshot state() { return workbench.read("","","","",""); }
    private Command parse() {
        return new Command(UUID.randomUUID(),"parse","live",state().revision(),TASK,CAPTURE,"","","","","",false);
    }
    private void drainOne() {
        db.sql("update analysis_job set available_at=clock_timestamp() where state='queued'").update();
        worker.poll();
    }
    private void grant(UUID id) throws IOException {
        var input = AnalysisRequestInfo.sample(CAPTURE);
        var permit = new GrantSource.Permit(id,monitoring.workspaceId(),monitoring.batch(false).generation(),
                TASK,CAPTURE,live.inputDigest(input),live.configDigest(),Instant.now().plusSeconds(600),1,
                30000,40000,5000,"USD",BigDecimal.ONE,BigDecimal.TEN,BigDecimal.ONE);
        var next = Files.writeString(dir.resolve("next.json"),JSON.writeValueAsString(permit));
        Files.move(next,dir.resolve("grant.json"),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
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

    @Test void singleUseGrantCoversExactlyTheReviewedCaptureAndNeverReplays() throws Exception {
        var preview = workbench.preview(new WorkbenchService.FileRequest("",true));
        var load = new Command(UUID.randomUUID(),"import","none",state().revision(),"","","","","","","",false);
        workbench.confirm(new WorkbenchService.Confirmation("",true,preview.digest(),load));
        assertEquals(100,effective());
        assertEquals("unconfigured",playback.status().liveState());
        assertEquals(403,submit(parse()).statusCode());
        grant(UUID.randomUUID());
        assertEquals("configured",playback.status().liveState());
        assertTrue(workbench.taskDetail(TASK).liveOptions().getFirst().allowed());
        db.sql("update import_batch set workspace_id=gen_random_uuid() where id='offline-v1'").update();
        assertEquals("unconfigured",playback.status().liveState());
        assertEquals(403,submit(parse()).statusCode());
        grant(UUID.randomUUID());

        db.sql("update collection_record set raw_answer=raw_answer || 'changed' where id=?").param(CAPTURE).update();
        assertEquals(403,submit(parse()).statusCode());
        db.sql("update collection_record set raw_answer=? where id=?")
                .params(AnalysisRequestInfo.sample(CAPTURE).rawAnswer(),CAPTURE).update();
        var first = parse();
        assertEquals(200,submit(first).statusCode());
        drainOne();
        grant(UUID.randomUUID()); // same sample and endpoint but a different approval
        drainOne();
        assertEquals("LIVE_NOT_ALLOWED",workbench.detail(TASK).attempts().getLast().error_code());
        assertFalse(state().busy());
        assertEquals(0,CALLS.get());

        // Replace the grant during the final database check, after send intent was committed.
        org.mockito.Mockito.doAnswer(invocation -> {
            Object allowed = invocation.callRealMethod();
            grant(UUID.randomUUID());
            return allowed;
        }).doCallRealMethod().when(jobs).maySend(org.mockito.ArgumentMatchers.any(),org.mockito.ArgumentMatchers.any());
        workbench.execute(parse());
        drainOne(); drainOne();
        assertEquals("LIVE_NOT_ALLOWED",workbench.detail(TASK).attempts().getLast().error_code());
        assertEquals(0,CALLS.get());

        var same = parse();
        assertEquals(200,submit(same).statusCode());
        assertEquals(200,submit(same).statusCode());
        drainOne();
        drainOne();
        assertEquals("validating",workbench.detail(TASK).row().state());
        assertEquals("exhausted",playback.status().liveState());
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
        assertTrue(v2.citation_urls().isEmpty());
        assertEquals("served-model",detail.invocations().getLast().model());
        assertTrue(db.sql("""
                select exists(select from analysis_invocation i join task_attempt a on a.id=i.operation_id
                  join analysis_result r on r.result_version=a.result_version and r.task_key=a.task_key
                    and r.generation=a.generation
                  where operation_id=? and i.draft is null and prompt_version='answer-analysis/v2'
                    and i.output_tokens=42 and i.response_format='json_schema' and r.rule_version=2)
                """).param(same.id().toString()).query(Boolean.class).single());
        assertEquals(200,submit(same).statusCode());
        assertEquals(403,submit(parse()).statusCode());
        assertEquals(409,submit(new Command(same.id(),"parse","mock",same.revision(),TASK,CAPTURE,"","","","","",false)).statusCode());

        grant(UUID.randomUUID());
        response=OUTPUT.replace("\"citation_urls\":[]","\"citation_urls\":[\"https://voltica.example/reference/b002/2\"]");
        workbench.execute(parse());
        drainOne(); drainOne(); drainOne();
        assertEquals("引用不匹配",workbench.detail(TASK).versions().getLast().problem());
        assertEquals(101,effective());
        assertEquals(2,CALLS.get());

        grant(UUID.randomUUID());
        workbench.execute(parse());
        drainOne();
        db.sql("update analysis_job set available_at=now() where state='queued'").update();
        var lease=jobs.claim().orElseThrow();
        tx.executeWithoutResult(t -> jobs.reserve(lease,live.requestTimeout()));
        assertTrue(jobs.maySend(lease,Duration.ofSeconds(60)));
        assertFalse(jobs.maySend(lease,Duration.ofSeconds(91)));
        db.sql("update analysis_job set available_at=now(),attempt=10 where state='running'").update();
        assertThrows(IllegalStateException.class,()->tx.executeWithoutResult(t->jobs.reserve(lease,live.requestTimeout())));
        worker.poll();
        assertEquals("OUTCOME_UNKNOWN",workbench.detail(TASK).attempts().getLast().error_code());
        assertEquals("exhausted",playback.status().liveState());
        assertFalse(state().busy());
        assertEquals(101,effective());
        assertEquals(2,CALLS.get());
    }
}
