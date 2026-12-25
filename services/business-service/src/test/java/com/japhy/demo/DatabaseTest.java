package com.japhy.demo;

import static org.junit.jupiter.api.Assertions.*;
import java.net.URI;
import java.net.http.*;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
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
    @LocalServerPort int port;

    @Test void initializesEmptyWorkbench() {
        assertEquals(List.of("V1__init.sql"), db.sql("""
                select script from flyway_schema_history where type='SQL' and success order by installed_rank
                """).query(String.class).list());
        var tables = db.sql("""
                select table_name from information_schema.tables
                where table_schema=current_schema() and table_type='BASE TABLE' and table_name<>'flyway_schema_history'
                order by table_name
                """).query(String.class).list();
        assertEquals(List.of("analysis_invocation", "analysis_job", "analysis_result", "asset", "audit_run",
                "collection_record", "connector", "expected_task", "import_batch", "intent", "metric_snapshot",
                "recovery_fixture", "report_correction", "task_attempt"), tables);
        for (var table : tables) {
            assertEquals(0, db.sql("select count(*) from " + table).query(Integer.class).single(), table);
        }
        assertEquals(0, db.sql("""
                select count(*) from information_schema.columns where table_schema=current_schema()
                and column_name in ('catalog','data','receipts','source_meta','simulate_failure','last_error')
                """).query(Integer.class).single());
    }

    @Test void statusCountsOnlyTheWorkbenchQueue() throws Exception {
        assertThrows(DataIntegrityViolationException.class, () ->
                db.sql("insert into analysis_job(request_key,sample) values ('one','原文')").update());
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/status"))
                .header("X-Request-ID","check-1").GET().build();
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(request,HttpResponse.BodyHandlers.ofString());
            assertEquals(200,response.statusCode());
            assertEquals("check-1",response.headers().firstValue("X-Request-ID").orElseThrow());
            var json = new JsonMapper();
            assertEquals(json.readTree("""
                    {"pending":0,"mode":"mock","requestId":"check-1","liveState":"disabled","liveModel":null,"liveIssue":null}
                    """),
                    json.readTree(response.body()));
        }
    }
}
