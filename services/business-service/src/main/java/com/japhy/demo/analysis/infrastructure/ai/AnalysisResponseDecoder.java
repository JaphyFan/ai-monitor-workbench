package com.japhy.demo.analysis.infrastructure.ai;

import com.japhy.demo.analysis.application.AnalysisOutcome;
import com.japhy.demo.analysis.domain.AnalysisDraft;
import java.util.ArrayList;
import java.util.List;
import org.springframework.ai.chat.metadata.EmptyUsage;
import org.springframework.ai.chat.model.ChatResponse;
import tools.jackson.databind.JsonNode;

final class AnalysisResponseDecoder {
    AnalysisOutcome decode(ChatResponse response) {
        var metadata = response.getMetadata();
        String model = AiModelProperties.validModel(metadata.getModel()) ? metadata.getModel() : null;
        var usage = metadata.getUsage();
        boolean missing = usage == null || usage instanceof EmptyUsage;
        Long input = missing ? null : count(usage.getPromptTokens());
        Long output = missing ? null : count(usage.getCompletionTokens());
        if (response.getResults().size() != 1)
            return new AnalysisOutcome(null, "MODEL_INVALID_RESPONSE", model, input, output);

        var generation = response.getResults().getFirst();
        var message = generation.getOutput();
        String problem = switch (generation.getMetadata().getFinishReasonCategory()) {
            case COMPLETED -> "";
            case TRUNCATED -> "MODEL_TRUNCATED";
            case TOOL_CALL -> "MODEL_TOOL_CALL";
            case FILTERED -> "MODEL_REFUSED";
            default -> "MODEL_INVALID_RESPONSE";
        };
        if (message.hasToolCalls()) problem = "MODEL_TOOL_CALL";
        if (!message.getMedia().isEmpty()) problem = "MODEL_INVALID_RESPONSE";
        if (!problem.isEmpty()) return new AnalysisOutcome(null, problem, model, input, output);
        try {
            AnalysisDraft draft = parse(message.getText());
            if (draft.evidenceText().isBlank())
                return new AnalysisOutcome(null, "MODEL_EMPTY_EVIDENCE", model, input, output);
            return new AnalysisOutcome(draft, "", model, input, output);
        } catch (IllegalArgumentException | tools.jackson.core.JacksonException invalid) {
            return new AnalysisOutcome(null, "MODEL_INVALID_OUTPUT", model, input, output);
        }
    }

    private static Long count(Integer n) { return n == null || n < 0 ? null : n.longValue(); }

    private AnalysisDraft parse(String text) {
        if (text == null || text.isBlank()) throw new IllegalArgumentException();
        var root = AnalysisPromptFactory.JSON.readTree(text);
        if (!root.isObject() || !root.propertyNames().equals(AnalysisPromptFactory.FIELDS.keySet())
                || !root.get("brand_mentioned").isBoolean() || !root.get("recommended").isBoolean())
            throw new IllegalArgumentException();
        return new AnalysisDraft(string(root.get("summary")), root.get("brand_mentioned").asBoolean(),
                root.get("recommended").asBoolean(), string(root.get("evidence_text")),
                strings(root.get("citation_urls")), strings(root.get("risk_flags")));
    }

    private String string(JsonNode value) {
        if (!value.isString()) throw new IllegalArgumentException();
        String s = value.asString();
        if (s.indexOf(0) >= 0 || s.codePointCount(0, s.length()) > 4096
                || s.codePoints().anyMatch(ch -> ch >= 0xd800 && ch <= 0xdfff))
            throw new IllegalArgumentException();
        return s;
    }

    private List<String> strings(JsonNode values) {
        if (!values.isArray()) throw new IllegalArgumentException();
        var result = new ArrayList<String>();
        for (JsonNode item : values) result.add(string(item));
        return result;
    }
}
