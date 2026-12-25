package com.japhy.demo.analysis.infrastructure.ai;

import static com.japhy.demo.analysis.infrastructure.ai.AnalysisModelTest.*;
import static org.junit.jupiter.api.Assertions.*;
import com.japhy.demo.analysis.application.LiveProvider;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class ChatCompletionsAdapterTest {
    private final AtomicInteger calls = new AtomicInteger();
    private HttpServer server;
    private String base;
    private volatile String path, method, authorization, apiKey, contentType, body;
    private volatile int status = 200;
    private volatile int delay;
    private volatile String response = """
        {"id":"chatcmpl-offline","object":"chat.completion","created":1234,"model":"returned-model",
        "choices":[{"index":0,"finish_reason":"stop","message":{"role":"assistant","content":%s}}],
        "usage":{"prompt_tokens":71,"completion_tokens":23,"total_tokens":94}}"""
            .formatted(AnalysisPromptFactory.JSON.writeValueAsString(OUTPUT));

    @BeforeEach void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        base = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
        server.createContext("/", exchange -> {
            try (exchange) {
                calls.incrementAndGet();
                path = exchange.getRequestURI().toString();
                method = exchange.getRequestMethod();
                authorization = exchange.getRequestHeaders().getFirst("Authorization");
                apiKey = exchange.getRequestHeaders().getFirst("api-key");
                contentType = exchange.getRequestHeaders().getFirst("Content-Type");
                body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                if (status == 0) return;
                if (delay > 0) {
                    try { Thread.sleep(delay); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
                }
                if (status == 307) exchange.getResponseHeaders().add("Location", base + "/redirect");
                if (status == 503) exchange.getResponseHeaders().add("Retry-After", "0");
                byte[] data = response.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(status, data.length);
                exchange.getResponseBody().write(data);
            }
        });
        server.start();
    }

    @AfterEach void stop() { if (server != null) server.stop(0); }

    private LiveProvider provider(String format, String token, long millis) throws IOException {
        var settings = new AiModelProperties("chat-completions", base, "custom-model", "local-test", format,
                token, Duration.ofMillis(100), Duration.ofMillis(millis), 5000);
        var prompts = AnalysisPromptFactory.load(format);
        var chat = new ChatCompletionsAdapter().create(settings, prompts.schema());
        return new SpringAiAnalysisProvider(chat, settings, prompts);
    }

    @Test void configuredLoopbackOmitsCredentialsAndDoesNotProbeOnStartup() throws IOException {
        var result = configured(environment().withProperty("AI_BASE_URL", base).withProperty("AI_API_KEY", ""));
        assertNull(result.issue());
        assertEquals(0, calls.get());
        assertEquals("", result.provider().analyze(INPUT).error());
        assertEquals(1, calls.get());
        assertEquals("/v1/chat/completions", path);
        assertNull(authorization);
        assertNull(apiKey);
        assertTrue(contentType.startsWith("application/json"));
        assertEquals(5000, AnalysisPromptFactory.JSON.readTree(body).get("max_tokens").asInt());
    }

    @Test void strictModeSendsExactlyOneRequestToConfiguredEndpoint() throws IOException {
        var outcome = provider("json_schema", "max_tokens", 60000).analyze(INPUT);
        assertEquals(1, calls.get());
        assertEquals("POST", method);
        assertEquals("/v1/chat/completions", path);
        assertEquals("Bearer local-test", authorization);
        JsonNode request = AnalysisPromptFactory.JSON.readTree(body);
        assertEquals("custom-model",request.get("model").asString());
        assertFalse(request.has("max_completion_tokens"));
        assertEquals(5000, request.get("max_tokens").asInt());
        assertFalse(request.has("tools"));
        var messages = request.get("messages");
        assertEquals(2, messages.size());
        assertEquals("system",messages.get(0).get("role").asString());
        assertEquals("user",messages.get(1).get("role").asString());
        var format = request.get("response_format");
        assertEquals("json_schema",format.get("type").asString());
        assertTrue(format.get("json_schema").get("strict").asBoolean());
        assertEquals(AnalysisPromptFactory.JSON.readTree(AnalysisPromptFactory.load("json_schema").schema()),
                format.get("json_schema").get("schema"));
        assertEquals("", outcome.error());
        assertEquals("returned-model", outcome.model());
        assertEquals(71L, outcome.inputTokens());
        assertEquals(23L, outcome.outputTokens());
        assertEquals("仅供比较", outcome.draft().evidenceText());
    }

    @Test void textAndObjectStrategiesUseSameSchemaAndAlternateLimitParameter() throws IOException {
        for (String strategy : new String[]{"json_object","prompt_json"}) {
            var outcome = provider(strategy, "max_completion_tokens", 60000).analyze(INPUT);
            assertEquals("", outcome.error());
            JsonNode request = AnalysisPromptFactory.JSON.readTree(body);
            assertEquals(5000, request.get("max_completion_tokens").asInt());
            assertFalse(request.has("max_tokens"));
            if (strategy.equals("json_object")) assertEquals(strategy,request.get("response_format").get("type").asString());
            else assertFalse(request.has("response_format"));
            assertTrue(request.get("messages").get(0).get("content").asString()
                .endsWith(AnalysisPromptFactory.load(strategy).schema()));
        }
        assertEquals(2, calls.get());
    }

    @Test void neverFollowsRedirectsRetriesFailuresOrLeaksVendorErrors() throws IOException {
        var provider = provider("json_schema", "max_tokens", 60000);
        response = "{\"error\":{\"message\":\"sensitive\"}}";
        for (var reason : Map.of(401, "MODEL_AUTH_FAILED", 403, "MODEL_AUTH_FAILED",
                429, "MODEL_RATE_LIMITED", 500, "MODEL_UNAVAILABLE", 503, "MODEL_UNAVAILABLE",
                307, "MODEL_REQUEST_REJECTED", 0, "OUTCOME_UNKNOWN").entrySet()) {
            status = reason.getKey();
            int before = calls.get();
            var outcome = provider.analyze(INPUT);
            assertEquals(reason.getValue(),outcome.error(), "status " + status);
            assertEquals(1, calls.get() - before);
            assertFalse(outcome.toString().contains("sensitive"));
        }
    }

    @Test void refusalWithOtherwiseValidContentFails() throws IOException {
        response = response.replace("\"role\":\"assistant\"", "\"role\":\"assistant\",\"refusal\":\"refused\"");
        assertEquals("MODEL_REFUSED",provider("json_schema", "max_tokens", 60000).analyze(INPUT).error());
        assertEquals(1, calls.get());
    }

    @Test void absentUsageStaysUnknownAndTruncationRejectsValidJson() throws IOException {
        var provider = provider("json_schema", "max_tokens", 60000);
        response = response.substring(0, response.lastIndexOf("],") + 1) + "}";
        var outcome = provider.analyze(INPUT);
        assertEquals("", outcome.error());
        assertNull(outcome.inputTokens());
        assertNull(outcome.outputTokens());
        response = response.replace("\"stop\"", "\"length\"");
        assertEquals("MODEL_TRUNCATED", provider.analyze(INPUT).error());
        assertEquals(2, calls.get());
    }

    @Test void delayedResponseIsUnknownAndNeverRetried() throws IOException {
        delay = 800;
        var outcome = provider("json_schema", "max_tokens", 180).analyze(INPUT);
        assertEquals("OUTCOME_UNKNOWN", outcome.error());
        assertEquals(1, calls.get());
    }
}
