package com.japhy.demo.analysis.infrastructure.ai;

import static org.junit.jupiter.api.Assertions.*;
import com.japhy.demo.analysis.application.AnalysisInput;
import com.japhy.demo.analysis.application.LiveConfiguration;
import com.japhy.demo.analysis.application.LiveProvider;
import java.io.IOException;
import java.io.InputStream;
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

    static MockEnvironment environment() throws IOException {
        var env = new MockEnvironment().withProperty("AI_BASE_URL", "https://gateway.example/v1")
                .withProperty("AI_MODEL", "vendor/model-id").withProperty("AI_API_KEY", "unit-test-key")
                .withProperty("AI_LIVE_ENABLED", "true");
        env.getPropertySources().addLast(new ResourcePropertySource("classpath:application.properties"));
        return env;
    }

    static LiveConfiguration configured(MockEnvironment env) {
        var config = new AiModelConfiguration();
        return config.liveConfiguration(env, List.of(config.chatCompletionsAdapter()));
    }

    @Test void onlyOneRegisteredProtocolAndValidSettingsEnableLive() throws IOException {
        var actual = configured(environment());
        assertNull(actual.issue());
        assertNotNull(actual.provider());
        assertEquals("vendor/model-id", actual.provider().model());
        assertEquals(Duration.ofSeconds(60), actual.provider().requestTimeout());
        assertEquals("json_schema", actual.provider().responseFormat());
        assertEquals(actual.provider().configDigest(), configured(
                environment().withProperty("AI_BASE_URL", "https://gateway.example/v1/")).provider().configDigest());
        var config = new AiModelConfiguration();
        var adapter = config.chatCompletionsAdapter();
        var duplicate = config.liveConfiguration(environment(), List.of(adapter, adapter));
        assertNull(duplicate.provider());
        assertEquals("所选模型协议重复注册", duplicate.issue());
        assertEquals(new LiveConfiguration(null, null), configured(environment()
                .withProperty("AI_LIVE_ENABLED", "false").withProperty("AI_MODEL", "")));
    }

    @Test void diagnosesInvalidSettingsWithoutEchoingValues() throws IOException {
        for (String[] setting : List.of(new String[]{"AI_PROTOCOL", "unknown", "未注册所选模型协议"},
                new String[]{"AI_LIVE_ENABLED", "yes", "Live 开关无效"},
                new String[]{"AI_BASE_URL", "", "未配置模型地址"},
                new String[]{"AI_MODEL", "bad model", "模型名称"},
                new String[]{"AI_API_KEY", "", "HTTPS 模型服务缺少 API 密钥"},
                new String[]{"AI_API_KEY", "secret key", "模型 API 密钥格式无效"},
                new String[]{"AI_TOKEN_PARAMETER", "unknown", "输出上限参数无效"},
                new String[]{"AI_REQUEST_TIMEOUT", "2s", "连接超时不能超过请求总时限"},
                new String[]{"AI_REQUEST_TIMEOUT", "0s", "请求总时限无效"},
                new String[]{"AI_CONNECT_TIMEOUT", "1", "连接超时无效"},
                new String[]{"AI_RESPONSE_FORMAT", "unknown", "模型输出策略无效"},
                new String[]{"AI_MAX_OUTPUT_TOKENS", "0", "最大输出 Token 数"},
                new String[]{"AI_MAX_OUTPUT_TOKENS", "unknown", "最大输出 Token 数"},
                new String[]{"monitor.ai.execution.max-retries", "1", "Live 自动重试"},
                new String[]{"monitor.ai.execution.max-concurrency", "2", "Live 并发数"})) {
            var invalid = configured(environment().withProperty(setting[0], setting[1]));
            assertNull(invalid.provider(), setting[0]);
            assertTrue(invalid.issue().startsWith(setting[2]), setting[0]);
            assertFalse(invalid.issue().contains("secret"));
        }
    }

    @Test void onlyCanonicalLoopbackCanUseHttpWithoutAKey() throws IOException {
        for (String address : List.of("http://127.0.0.1:8080/v1", "http://[::1]:8080/v1/", "http://127.0.0.1")) {
            var live = configured(environment().withProperty("AI_API_KEY", "").withProperty("AI_BASE_URL", address));
            assertNull(live.issue(), address);
            assertNotNull(live.provider(), address);
        }
        for (String address : List.of("http://localhost:8080", "http://127.1", "http://127.0.0.2",
                "http://0.0.0.0", "http://127.0.0.1.invalid", "http://[::ffff:127.0.0.1]",
                "http://[0:0:0:0:0:0:0:1]", "http://[::1%25zone]", "http://127.0.0.1:",
                "http://127.0.0.1:0", "http://127.0.0.1:65536", "http://127.0.0.1:080",
                "http://127.0.0.1@example.invalid", "http://user:secret@127.0.0.1",
                "https://user:secret@example.invalid", "https://a/b?q=secret", "https://a/#fragment",
                "https://a/b/../c", "https://a/../b", "https://a/%2e", "https://a//b", "https://[")) {
            var invalid = configured(environment().withProperty("AI_BASE_URL", address));
            assertNull(invalid.provider(), address);
            assertTrue(invalid.issue().startsWith("模型地址无效"), address);
            assertFalse(invalid.issue().contains("secret"));
        }
    }

    @Test void malformedSettingsOrClientFailureProduceASafeBean() throws IOException {
        new ApplicationContextRunner().withUserConfiguration(AiModelConfiguration.class)
                .withPropertyValues("monitor.ai.live-enabled=bad")
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    assertNull(context.getBeanProvider(LiveProvider.class).getIfAvailable());
                    var result = context.getBean(LiveConfiguration.class);
                    assertNull(result.provider());
                    assertTrue(result.issue().startsWith("Live 开关无效"));
                });
        AiProtocolAdapter broken = new AiProtocolAdapter() {
            public String protocol() { return "chat-completions"; }
            public ChatModel create(AiModelProperties settings, String schema) {
                throw new IllegalArgumentException(settings.apiKey());
            }
        };
        assertEquals(new LiveConfiguration(null, "模型客户端初始化失败"),
                new AiModelConfiguration().liveConfiguration(environment(), List.of(broken)));
    }

    @Test void missingSchemaIsReportedSeparatelyFromClientFailure() throws IOException {
        var thread = Thread.currentThread();
        var previous = thread.getContextClassLoader();
        var env = environment();
        try {
            thread.setContextClassLoader(new ClassLoader(previous) {
                @Override public InputStream getResourceAsStream(String name) {
                    if (name.equals("prompts/answer-analysis/v5/schema.json")) return null;
                    return super.getResourceAsStream(name);
                }
            });
            assertEquals(new LiveConfiguration(null, "分析提示词或输出 Schema 缺失或无效"), configured(env));
        } finally {
            thread.setContextClassLoader(previous);
        }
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
        var provider = config.liveConfiguration(environment().withProperty("AI_PROTOCOL", alternate.protocol()),
                List.of(config.chatCompletionsAdapter(), alternate)).provider();
        assertNotNull(provider);
        var outcome = provider.analyze(INPUT);
        assertEquals(1, calls.get());
        assertEquals("", outcome.error());
        assertEquals("仅供比较", outcome.draft().evidenceText());
        assertNull(outcome.inputTokens());
        assertFalse(outcome.toString().contains("仅供比较"));
    }

    @Test void promptPreservesTemplateAndBindsExactlyTheFourInputFields() throws IOException {
        var settings = AiModelProperties.read(environment(), "chat-completions");
        var prompts = AnalysisPromptFactory.load("json_schema");
        var system = new ClassPathResource("prompts/answer-analysis/v5/system.txt")
                .getContentAsString(StandardCharsets.UTF_8);
        var messages = prompts.create(INPUT).getInstructions();
        assertEquals(system, messages.getFirst().getText());
        assertTrue(system.contains("needs_verification 按整条回答判断"));
        assertTrue(system.contains("其他对象乙"));
        assertTrue(system.contains("通用场景"));
        assertTrue(system.contains("无需人工核验"));
        assertTrue(system.contains("必须覆盖风险原句"));
        assertFalse(new ClassPathResource("prompts/answer-analysis/v4/system.txt").exists());
        assertTrue(system.contains("review_required"));
        assertFalse(new ClassPathResource("prompts/answer-analysis/v2/system.txt").exists());
        var user = messages.getLast().getText();
        var node = AnalysisPromptFactory.JSON.readTree(user);
        assertEquals(4, node.size());
        assertEquals(INPUT.targetName(), node.get("target_name").asString());
        assertEquals(INPUT.question(), node.get("question").asString());
        assertEquals(INPUT.rawAnswer(), node.get("raw_answer").asString());
        assertEquals(INPUT.sourceUrl(), node.get("source_url").asString());
        assertFalse(settings.toString().contains("unit-test-key"));
        assertFalse(INPUT.toString().contains(INPUT.rawAnswer()));
        assertTrue(prompts.inputDigest(INPUT).matches("[a-f0-9]{64}"));
        assertNotEquals(prompts.inputDigest(INPUT), prompts.inputDigest(
                new AnalysisInput(INPUT.targetName(), INPUT.question(), "不同回答", INPUT.sourceUrl())));
        assertNotEquals(prompts.inputDigest(INPUT), AnalysisPromptFactory.load("prompt_json").inputDigest(INPUT));
        assertEquals(settings.digest(), configured(environment().withProperty("AI_API_KEY", "new-key")).provider().configDigest());
        for (String[] change : List.of(new String[]{"AI_MODEL", "other-model"},
                new String[]{"AI_BASE_URL", "https://other.example/v1"},
                new String[]{"AI_TOKEN_PARAMETER", "max_completion_tokens"},
                new String[]{"AI_RESPONSE_FORMAT", "json_object"},
                new String[]{"AI_MAX_OUTPUT_TOKENS", "100"}, new String[]{"AI_REQUEST_TIMEOUT", "50s"})) {
            assertNotEquals(settings.digest(), configured(environment().withProperty(change[0], change[1]))
                    .provider().configDigest());
        }
        assertThrows(IllegalArgumentException.class, () -> new AnalysisPromptFactory(system, "{}", "json_schema"));
        assertThrows(IllegalArgumentException.class, () -> new AnalysisPromptFactory("", prompts.schema(), "json_schema"));
        assertThrows(IllegalArgumentException.class,
                () -> new AnalysisPromptFactory(system.replace("5. summary", "5. result"),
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
