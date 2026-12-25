package com.japhy.demo.analysis.infrastructure.ai;

import static com.japhy.demo.analysis.application.WorkPort.Binding.PROMPT_VERSION;

import com.japhy.demo.analysis.application.AnalysisInput;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

final class AnalysisPromptFactory {
    private static final Pattern RULE_FIELD = Pattern.compile("\\b[a-z][a-z_]*\\b");
    static final JsonMapper JSON = JsonMapper.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).build();
    static final Map<String, String> FIELDS = Map.of("summary", "string", "brand_mentioned", "boolean",
            "recommended", "boolean", "evidence_text", "string", "citation_urls", "array", "risk_flags", "array");

    private final String system;
    private final String schema;

    static AnalysisPromptFactory load(String format) throws IOException {
        return new AnalysisPromptFactory(read("system.txt"), read("schema.json"), format);
    }

    private static String read(String file) throws IOException {
        byte[] bytes = new ClassPathResource("prompts/" + PROMPT_VERSION + "/" + file).getContentAsByteArray();
        return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
    }

    AnalysisPromptFactory(String system, String schema, String format) {
        JsonNode root = JSON.readTree(schema);
        JsonNode fields = root.path("properties");
        JsonNode required = root.path("required");
        // The prompt names the output fields inline in the numbered rules, alongside input references.
        var namedFields = system.lines().filter(line -> line.matches("[1-5]\\. .*"))
                .flatMap(line -> RULE_FIELD.matcher(line).results().map(match -> match.group()))
                .filter(name -> !List.of("target_name", "question", "raw_answer", "source_url",
                        "true", "false", "needs_verification", "review_required").contains(name))
                .collect(Collectors.toSet());
        if (!namedFields.equals(FIELDS.keySet()) || !"object".equals(root.path("type").asString(""))
                || !root.path("additionalProperties").isBoolean() || root.path("additionalProperties").asBoolean()
                || !fields.propertyNames().equals(FIELDS.keySet()) || !required.isArray()
                || required.size() != FIELDS.size()
                || !StreamSupport.stream(required.spliterator(), false).map(node -> node.asString(""))
                    .collect(Collectors.toSet()).equals(FIELDS.keySet())
                || !FIELDS.entrySet().stream().allMatch(field -> {
                    JsonNode spec = fields.path(field.getKey());
                    return field.getValue().equals(spec.path("type").asString(""))
                            && (!field.getValue().equals("array")
                            || "string".equals(spec.path("items").path("type").asString("")));
                })
                || !JSON.readTree("[\"needs_verification\",\"review_required\"]")
                    .equals(fields.path("risk_flags").path("items").path("enum")))
            throw new IllegalArgumentException("分析资源与六字段契约不匹配");
        this.schema = schema;
        boolean nativeSchema = format.equals("json_schema");
        this.system = nativeSchema ? system : system + "\n\nJSON Schema\n" + schema;
    }

    String schema() { return schema; }

    private String user(AnalysisInput input) {
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("target_name", input.targetName());
        fields.put("question", input.question());
        fields.put("raw_answer", input.rawAnswer());
        fields.put("source_url", input.sourceUrl());
        return JSON.writeValueAsString(fields);
    }

    Prompt create(AnalysisInput input) {
        return new Prompt(new SystemMessage(system), new UserMessage(user(input)));
    }

    String inputDigest(AnalysisInput input) { return digest(PROMPT_VERSION, system, schema, user(input)); }

    static String digest(Object... values) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(JSON.writeValueAsBytes(values));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException(unavailable);
        }
    }
}
