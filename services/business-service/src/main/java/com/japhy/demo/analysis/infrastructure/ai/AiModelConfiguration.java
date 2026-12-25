package com.japhy.demo.analysis.infrastructure.ai;

import com.japhy.demo.analysis.application.LiveProvider;
import java.io.IOException;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

@Configuration(proxyBeanMethods = false)
class AiModelConfiguration {
    @Bean AiProtocolAdapter chatCompletionsAdapter() { return new ChatCompletionsAdapter(); }

    @Bean LiveProvider liveProvider(Environment environment, List<AiProtocolAdapter> adapters) {
        try {
            if (!"true".equalsIgnoreCase(environment.getProperty("monitor.ai.live-enabled"))) return null;
            AiModelProperties settings = AiModelProperties.read(environment, false);
            var matches = adapters.stream().filter(a -> a.protocol().equals(settings.protocol())).toList();
            if (matches.size() != 1) return null;
            var prompts = AnalysisPromptFactory.load(settings.responseFormat());
            var model = matches.getFirst().create(settings, prompts.schema());
            return new SpringAiAnalysisProvider(model, settings, prompts);
        } catch (IOException | RuntimeException unavailable) {
            // No raw configuration exception in logs. Status reports unavailable while Mock stays usable.
            return null;
        }
    }
}
