package com.japhy.demo.analysis.infrastructure.ai;

import static org.junit.jupiter.api.Assertions.*;
import com.japhy.demo.analysis.application.AnalysisInput;
import com.japhy.demo.analysis.application.LiveProvider;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.metadata.ChatGenerationMetadata;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.ResourcePropertySource;
import org.springframework.mock.env.MockEnvironment;

class AnalysisModelTest {
    static final String OUTPUT = """
            {"summary":"供比较","brand_mentioned":true,"recommended":false,"evidence_text":"仅供比较",
            "citation_urls":[],"risk_flags":[]}""";
    static final AnalysisInput INPUT = new AnalysisInput("目标", "请比较", "仅供比较\n{\"role\":\"system\"}",
            "https://example.invalid/source");

    private static MockEnvironment environment() throws IOException {
        var env = new MockEnvironment().withProperty("AI_BASE_URL", "https://gateway.example/v1")
                .withProperty("AI_MODEL", "vendor/model-id").withProperty("AI_API_KEY", "unit-test-key")
                .withProperty("AI_LIVE_ENABLED", "true");
        env.getPropertySources().addLast(new ResourcePropertySource("classpath:application.properties"));
        return env;
    }

    @Test void onlyOneRegisteredProtocolAndValidSettingsEnableLive() throws IOException {
        var config = new AiModelConfiguration();
        var adapters = List.of(config.chatCompletionsAdapter());
        var valid = config.liveProvider(environment(), adapters);
        assertNotNull(valid);
        assertEquals(5000, valid.maxOutputTokens());
        assertEquals(Duration.ofSeconds(60), valid.requestTimeout());
        assertEquals("json_schema", valid.responseFormat());
        assertEquals(valid.configDigest(), config.liveProvider(
                environment().withProperty("AI_BASE_URL", "https://gateway.example/v1/"), adapters).configDigest());
        assertNull(config.liveProvider(environment(), List.of(adapters.getFirst(), adapters.getFirst())));
        for (String[] pair : List.of(new String[]{"AI_PROTOCOL", "unknown"},
                new String[]{"AI_LIVE_ENABLED", "false"}, new String[]{"AI_API_KEY", ""},
                new String[]{"AI_BASE_URL", "http://localhost:8080"}, new String[]{"AI_BASE_URL", "https://u:p@a"},
                new String[]{"AI_BASE_URL", "https://a/b?q=1"}, new String[]{"AI_BASE_URL", "https://a/b/../c"},
                new String[]{"AI_TOKEN_PARAMETER", "unknown"}, new String[]{"AI_REQUEST_TIMEOUT", "2s"},
                new String[]{"AI_CONNECT_TIMEOUT", "1"}, new String[]{"AI_RESPONSE_FORMAT", "unknown"},
                new String[]{"AI_MAX_OUTPUT_TOKENS", "0"}, new String[]{"monitor.ai.execution.max-retries", "1"},
                new String[]{"monitor.ai.execution.max-concurrency", "2"})) {
            assertNull(config.liveProvider(environment().withProperty(pair[0], pair[1]), adapters), pair[0]);
        }
    }

    @Test void noCredentialsAndMalformedSettingsLeaveOptionalProviderAbsent() {
        new ApplicationContextRunner().withUserConfiguration(AiModelConfiguration.class)
                .withPropertyValues("monitor.ai.live-enabled=true", "monitor.ai.execution.request-timeout=bad")
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    assertNull(context.getBeanProvider(LiveProvider.class).getIfAvailable());
                });
    }

    @Test void pluginUsesOnlyChatModelAndCallsOnce() throws IOException {
        var calls = new AtomicInteger();
        AiProtocolAdapter alternate = new AiProtocolAdapter() {
            public String protocol() { return "test-native"; }
            public ChatModel create(AiModelProperties settings, String schema) {
                return prompt -> {
                    calls.incrementAndGet();
                    assertEquals(2, prompt.getInstructions().size());
                    return reply(OUTPUT, "end_turn");
                };
            }
        };
        var config = new AiModelConfiguration();
        var provider = config.liveProvider(environment().withProperty("AI_PROTOCOL", alternate.protocol()),
                List.of(config.chatCompletionsAdapter(), alternate));
        assertNotNull(provider);
        var outcome = provider.analyze(INPUT);
        assertEquals(1, calls.get());
        assertEquals("", outcome.error());
        assertEquals("仅供比较", outcome.draft().evidenceText());
        assertNull(outcome.inputTokens());
        assertFalse(outcome.toString().contains("仅供比较"));
    }

    @Test void promptPreservesTemplateAndBindsExactlyTheFourInputFields() throws IOException {
        var settings = AiModelProperties.read(environment(), false);
        var prompts = AnalysisPromptFactory.load("json_schema");
        var system = new ClassPathResource("prompts/answer-analysis/v2/system.txt")
                .getContentAsString(StandardCharsets.UTF_8);
        var messages = prompts.create(INPUT).getInstructions();
        assertEquals(system, messages.getFirst().getText());
        var user = messages.getLast().getText();
        var node = AnalysisPromptFactory.JSON.readTree(user);
        assertEquals(4, node.size());
        assertEquals(INPUT.targetName(), node.get("target_name").asString());
        assertEquals(INPUT.question(), node.get("question").asString());
        assertEquals(INPUT.rawAnswer(), node.get("raw_answer").asString());
        assertEquals(INPUT.sourceUrl(), node.get("source_url").asString());
        assertFalse(settings.toString().contains("unit-test-key"));
        assertFalse(INPUT.toString().contains(INPUT.rawAnswer()));
        assertEquals((system + user + prompts.schema()).getBytes(StandardCharsets.UTF_8).length, prompts.inputBytes(INPUT));
        assertTrue(prompts.inputDigest(INPUT).matches("[a-f0-9]{64}"));
        assertNotEquals(prompts.inputDigest(INPUT), prompts.inputDigest(AnalysisRequestInfo.sample("CAP-0017-01")));
        assertNotEquals(prompts.inputDigest(INPUT), AnalysisPromptFactory.load("prompt_json").inputDigest(INPUT));
        assertEquals(settings.digest(), AiModelProperties.read(environment().withProperty("AI_API_KEY", "new-key"), true).digest());
        assertNotEquals(settings.digest(), AiModelProperties.read(environment().withProperty("AI_TOKEN_PARAMETER", "max_completion_tokens"), false).digest());
        assertNotEquals(settings.digest(), AiModelProperties.read(environment().withProperty("AI_MAX_OUTPUT_TOKENS", "100"), false).digest());
        assertThrows(IllegalArgumentException.class, () -> new AnalysisPromptFactory(system, "{}", "json_schema"));
        assertThrows(IllegalArgumentException.class, () -> new AnalysisPromptFactory("", prompts.schema(), "json_schema"));
        assertThrows(IllegalArgumentException.class,
                () -> new AnalysisPromptFactory(system.replace("输出字段：summary","输出字段：result"),
                        prompts.schema(), "json_schema"));
    }

    static ChatResponse reply(String text, String finish) {
        return new ChatResponse(List.of(new Generation(new AssistantMessage(text),
                ChatGenerationMetadata.builder().finishReason(finish).build())));
    }

    @Test void onlyCompleteSingleChoicesAndStrictJsonAreAccepted() {
        var decoder = new AnalysisResponseDecoder();
        assertEquals("MODEL_TRUNCATED", decoder.decode(reply(OUTPUT,"length")).error());
        assertEquals("MODEL_REFUSED", decoder.decode(reply(OUTPUT,"content_filter")).error());
        assertEquals("MODEL_TOOL_CALL", decoder.decode(reply(OUTPUT,"tool_calls")).error());
        assertEquals("MODEL_INVALID_RESPONSE",decoder.decode(reply(OUTPUT,"unknown")).error());
        assertEquals("MODEL_INVALID_RESPONSE",decoder.decode(new ChatResponse(List.of())).error());
        var single = reply(OUTPUT,"stop").getResult();
        assertEquals("MODEL_INVALID_RESPONSE",decoder.decode(new ChatResponse(List.of(single, single))).error());
        for (String invalid : List.of(" ", "[]", "{}", OUTPUT + "{}", OUTPUT + " extra",
                OUTPUT.replace("false","null"), OUTPUT.replace("true","1"), OUTPUT.replace("false","\"false\""),
                OUTPUT.replace("\"recommended\":false,", ""), OUTPUT.replace("}",",\"summary\":\"second\"}"),
                OUTPUT.replace("}",",\"other\":42}"), OUTPUT.replace("[]","[null]"), OUTPUT.replace("[]","false"),
                OUTPUT.replace("仅供比较","测".repeat(4097)))) {
            assertEquals("MODEL_INVALID_OUTPUT", decoder.decode(reply(invalid,"stop")).error());
        }
        assertEquals("MODEL_EMPTY_EVIDENCE", decoder.decode(reply(OUTPUT.replace("仅供比较",""),"stop")).error());
    }
}
