package com.japhy.demo.analysis.infrastructure.ai;

import java.net.URI;
import java.time.Duration;
import java.util.Set;
import org.springframework.boot.convert.DurationStyle;
import org.springframework.core.env.PropertyResolver;

/** Immutable verified settings. Never render credentials in diagnostics. */
record AiModelProperties(String protocol, String baseUrl, String model, String apiKey, String responseFormat,
                         String tokenParameter, Duration connectTimeout, Duration requestTimeout, int maxOutputTokens) {
    static AiModelProperties read(PropertyResolver source, boolean offline) {
        var execution = "monitor.ai.execution.";
        String baseUrl = source.getRequiredProperty("monitor.ai.base-url").replaceFirst("/$", "");
        URI uri = URI.create(baseUrl);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getPort() > 65535 || uri.getPort() == 0
                || uri.getUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null
                || !uri.getRawPath().matches("(/[a-zA-Z0-9._~-]+)*") || !uri.equals(uri.normalize()))
            throw new IllegalArgumentException("模型地址无效");
        String model = source.getRequiredProperty("monitor.ai.model");
        String format = source.getRequiredProperty("monitor.ai.response-format");
        Duration connect = duration(source.getRequiredProperty(execution + "connect-timeout"));
        Duration request = duration(source.getRequiredProperty(execution + "request-timeout"));
        int tokens = Integer.parseInt(source.getRequiredProperty(execution + "max-output-tokens"));
        if (!validModel(model) || !Set.of("json_schema", "json_object", "prompt_json").contains(format)
                || tokens < 1 || connect.compareTo(request) > 0
                || !"1".equals(source.getRequiredProperty(execution + "max-concurrency"))
                || !"0".equals(source.getRequiredProperty(execution + "max-retries")))
            throw new IllegalArgumentException("模型参数不受支持");
        return new AiModelProperties(source.getRequiredProperty("monitor.ai.protocol"), baseUrl, model,
                offline ? "" : source.getRequiredProperty("monitor.ai.api-key"), format,
                source.getRequiredProperty("monitor.ai.token-parameter"), connect, request, tokens);
    }

    static boolean validModel(String value) {
        return value != null && !value.isBlank() && value.length() <= 200
                && value.codePoints().noneMatch(c -> Character.isISOControl(c) || Character.isWhitespace(c));
    }

    private static Duration duration(String value) {
        if (!value.matches("[1-9][0-9]*(ms|s|m)")) throw new IllegalArgumentException("调用时限需指定单位");
        Duration result = DurationStyle.detectAndParse(value);
        if (result.toMillis() > Integer.MAX_VALUE) throw new IllegalArgumentException("调用时限过长");
        return result;
    }

    String digest() {
        return AnalysisPromptFactory.digest(protocol, baseUrl, model, responseFormat, connectTimeout.toMillis(),
                requestTimeout.toMillis(), maxOutputTokens, 1, 0, tokenParameter);
    }

    @Override public String toString() { return "AiModelProperties[redacted]"; }
}
