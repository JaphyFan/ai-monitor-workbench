package com.japhy.demo.analysis.infrastructure.ai;

import com.japhy.demo.analysis.application.AnalysisInput;
import com.japhy.demo.analysis.application.AnalysisOutcome;
import com.japhy.demo.analysis.application.LiveProvider;
import java.time.Duration;
import java.util.Objects;
import org.springframework.ai.chat.model.ChatModel;

final class SpringAiAnalysisProvider implements LiveProvider {
    private final ChatModel chat;
    private final AiModelProperties settings;
    private final AnalysisPromptFactory prompts;
    private final AnalysisResponseDecoder decoder = new AnalysisResponseDecoder();

    SpringAiAnalysisProvider(ChatModel chat, AiModelProperties settings, AnalysisPromptFactory prompts) {
        this.chat = Objects.requireNonNull(chat);
        this.settings = settings;
        this.prompts = prompts;
    }

    @Override public String baseUrl() { return settings.baseUrl(); }
    @Override public String model() { return settings.model(); }
    @Override public String responseFormat() { return settings.responseFormat(); }
    @Override public String protocol() { return settings.protocol(); }
    @Override public int maxOutputTokens() { return settings.maxOutputTokens(); }
    @Override public Duration requestTimeout() { return settings.requestTimeout(); }
    @Override public String configDigest() { return settings.digest(); }
    @Override public String inputDigest(AnalysisInput input) { return prompts.inputDigest(input); }
    @Override public int inputBytes(AnalysisInput input) { return prompts.inputBytes(input); }

    @Override public AnalysisOutcome analyze(AnalysisInput input) {
        try {
            var prompt = prompts.create(input);
            long start = System.nanoTime();
            var response = chat.call(prompt);
            if (System.nanoTime() - start >= requestTimeout().toNanos()) return failure("OUTCOME_UNKNOWN");
            return decoder.decode(response);
        } catch (ModelFailure expected) {
            return failure(expected.getMessage());
        } catch (RuntimeException unknown) {
            return failure("OUTCOME_UNKNOWN");
        }
    }

    private AnalysisOutcome failure(String error) { return new AnalysisOutcome(null, error, null, null, null); }
}
