package com.japhy.demo.analysis.infrastructure.ai;

import java.net.URI;
import java.time.Duration;
import java.util.Set;
import org.springframework.boot.convert.DurationStyle;
import org.springframework.core.env.PropertyResolver;

/** Immutable verified settings. Never render credentials in diagnostics. */
record AiModelProperties(String protocol, String baseUrl, String model, String apiKey, String responseFormat,
                         String tokenParameter, Duration connectTimeout, Duration requestTimeout, int maxOutputTokens) {
    private static final String BAD_TARGET = "模型地址无效，请使用 HTTPS 或仅在 127.0.0.1、[::1] 上使用 HTTP";
    private static final String BAD_LIMIT = "最大输出 Token 数必须是正整数";

    /** Only constants from local validation may be shown as diagnostics. */
    static final class InvalidSetting extends IllegalArgumentException {
        private InvalidSetting(String issue) { super(issue); }
    }

    AiModelProperties {
        if (baseUrl.isBlank()) throw new InvalidSetting("未配置模型地址");
        if (baseUrl.endsWith("/")) baseUrl = baseUrl.substring(0, baseUrl.length() - 1);
        URI uri;
        try {
            uri = URI.create(baseUrl);
        } catch (IllegalArgumentException malformed) {
            throw new InvalidSetting(BAD_TARGET);
        }
        String host = uri.getHost();
        int port = uri.getPort();
        if (host == null || port > 65535 || port == 0
                || !uri.getRawAuthority().equals(host + (port < 0 ? "" : ":" + port))
                || uri.getRawQuery() != null || uri.getRawFragment() != null
                || !uri.getRawPath().matches("(/(?!\\.{1,2}(/|$))[a-zA-Z0-9._~-]+)*"))
            throw new InvalidSetting(BAD_TARGET);
        boolean localHttp = "http".equals(uri.getScheme()) && ("127.0.0.1".equals(host) || "[::1]".equals(host));
        if (!localHttp && !"https".equals(uri.getScheme())) throw new InvalidSetting(BAD_TARGET);
        if (!validModel(model)) throw new InvalidSetting("模型名称缺失或格式无效");
        if (!localHttp && apiKey.isEmpty()) throw new InvalidSetting("HTTPS 模型服务缺少 API 密钥");
        if (!apiKey.matches("[!-~]*")) throw new InvalidSetting("模型 API 密钥格式无效");
        if (!Set.of("json_schema", "json_object", "prompt_json").contains(responseFormat))
            throw new InvalidSetting("模型输出策略无效，请使用 json_schema、json_object 或 prompt_json");
        if (!Set.of("max_tokens", "max_completion_tokens").contains(tokenParameter))
            throw new InvalidSetting("输出上限参数无效，请使用 max_tokens 或 max_completion_tokens");
        if (maxOutputTokens < 1) throw new InvalidSetting(BAD_LIMIT);
        if (connectTimeout.compareTo(requestTimeout) > 0)
            throw new InvalidSetting("连接超时不能超过请求总时限");
    }

    static AiModelProperties read(PropertyResolver source, String protocol) {
        var execution = "monitor.ai.execution.";
        if (!"1".equals(source.getProperty(execution + "max-concurrency")))
            throw new InvalidSetting("Live 并发数必须为 1");
        if (!"0".equals(source.getProperty(execution + "max-retries")))
            throw new InvalidSetting("Live 自动重试次数必须为 0");
        int tokens;
        try {
            tokens = Integer.parseInt(source.getProperty(execution + "max-output-tokens", ""));
        } catch (NumberFormatException malformed) {
            throw new InvalidSetting(BAD_LIMIT);
        }
        return new AiModelProperties(protocol, source.getProperty("monitor.ai.base-url", ""),
                source.getProperty("monitor.ai.model", ""), source.getProperty("monitor.ai.api-key", ""),
                source.getProperty("monitor.ai.response-format", ""), source.getProperty("monitor.ai.token-parameter", ""),
                duration(source.getProperty(execution + "connect-timeout", ""), "连接超时"),
                duration(source.getProperty(execution + "request-timeout", ""), "请求总时限"), tokens);
    }

    static boolean validModel(String value) {
        return value != null && !value.isBlank() && value.length() <= 200
                && value.codePoints().noneMatch(c -> Character.isISOControl(c) || Character.isWhitespace(c));
    }

    private static Duration duration(String value, String name) {
        try {
            if (value.matches("[1-9][0-9]*(ms|s|m)")) {
                Duration result = DurationStyle.detectAndParse(value);
                if (result.toMillis() <= Integer.MAX_VALUE) return result;
            }
        } catch (ArithmeticException | IllegalArgumentException outOfRange) {
            // Avoid exposing the supplied value or parser exception.
        }
        throw new InvalidSetting(name + "无效，请使用带 ms、s 或 m 单位的正整数且不超过 2147483647 毫秒");
    }

    String digest() {
        return AnalysisPromptFactory.digest(protocol, baseUrl, model, responseFormat, connectTimeout.toMillis(),
                requestTimeout.toMillis(), maxOutputTokens, 1, 0, tokenParameter);
    }

    @Override public String toString() { return "AiModelProperties[redacted]"; }
}
