package com.japhy.demo.analysis.infrastructure.ai;

import com.japhy.demo.analysis.application.LiveConfiguration;
import java.io.IOException;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

@Configuration(proxyBeanMethods = false)
class AiModelConfiguration {
    @Bean AiProtocolAdapter chatCompletionsAdapter() { return new ChatCompletionsAdapter(); }

    @Bean LiveConfiguration liveConfiguration(Environment environment, List<AiProtocolAdapter> adapters) {
        AiModelProperties settings;
        AiProtocolAdapter adapter;
        try {
            String enabled = environment.getProperty("monitor.ai.live-enabled", "false");
            if ("false".equalsIgnoreCase(enabled)) return new LiveConfiguration(null, null);
            if (!"true".equalsIgnoreCase(enabled)) return issue("Live 开关无效，请使用 true 或 false");
            String protocol = environment.getProperty("monitor.ai.protocol", "");
            var matches = adapters.stream().filter(a -> a.protocol().equals(protocol)).toList();
            if (matches.isEmpty()) return issue("未注册所选模型协议");
            if (matches.size() > 1) return issue("所选模型协议重复注册");
            adapter = matches.getFirst();
            settings = AiModelProperties.read(environment, protocol);
        } catch (AiModelProperties.InvalidSetting invalid) {
            return issue(invalid.getMessage());
        } catch (RuntimeException unreadable) {
            return issue("无法读取模型配置，请检查环境变量");
        }

        AnalysisPromptFactory prompts;
        try {
            prompts = AnalysisPromptFactory.load(settings.responseFormat());
        } catch (IOException | RuntimeException invalidResource) {
            return issue("分析提示词或输出 Schema 缺失或无效");
        }
        try {
            var model = adapter.create(settings, prompts.schema());
            return new LiveConfiguration(new SpringAiAnalysisProvider(model, settings, prompts), null);
        } catch (RuntimeException unavailable) {
            return issue("模型客户端初始化失败");
        }
    }

    private static LiveConfiguration issue(String issue) { return new LiveConfiguration(null, issue); }
}
