package com.japhy.demo.analysis.infrastructure.ai;

import java.io.IOException;
import java.net.Proxy;
import okhttp3.Headers;
import okhttp3.HttpUrl;
import okhttp3.Interceptor;
import okhttp3.OkHttpClient;
import okhttp3.Response;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatModel.ResponseFormat;
import org.springframework.ai.openai.OpenAiChatOptions;

final class ChatCompletionsAdapter implements AiProtocolAdapter {
    @Override public String protocol() { return "chat-completions"; }

    @Override public ChatModel create(AiModelProperties settings, String schema) {
        var options = OpenAiChatOptions.builder().baseUrl(settings.baseUrl()).model(settings.model())
                .apiKey(settings.apiKey()).timeout(settings.requestTimeout()).maxRetries(0);
        switch (settings.tokenParameter()) {
            case "max_tokens" -> options.maxTokens(settings.maxOutputTokens());
            case "max_completion_tokens" -> options.maxCompletionTokens(settings.maxOutputTokens());
            default -> throw new IllegalArgumentException("输出上限参数无效");
        }
        switch (settings.responseFormat()) {
            case "json_schema" -> options.responseFormat(ResponseFormat.builder().jsonSchema(schema).strict(true).build());
            case "json_object" -> options.responseFormat(ResponseFormat.builder().type(ResponseFormat.Type.JSON_OBJECT).build());
            case "prompt_json" -> { /* Schema is already in the system message. */ }
            default -> throw new IllegalArgumentException("输出策略无效");
        }

        // Spring AI 2.1's HTTP builder hardcodes connection retries. Terminate its application
        // interceptor chain here and execute the SDK request on a single-attempt transport.
        var transport = new SingleAttempt(settings);
        var delegate = OpenAiChatModel.builder().options(options.build())
                .httpClientBuilderCustomizer(builder -> builder.interceptor(transport)).build();
        return prompt -> {
            var exchange = new Exchange();
            transport.current.set(exchange);
            try {
                return delegate.call(prompt);
            } catch (RuntimeException failure) {
                throw new ModelFailure(exchange.error);
            } finally {
                transport.current.remove();
            }
        };
    }

    private static final class Exchange {
        boolean started;
        boolean sent;
        String error = "OUTCOME_UNKNOWN";
    }

    private static final class SingleAttempt implements Interceptor {
        private final ThreadLocal<Exchange> current = new ThreadLocal<>();
        private final OkHttpClient client;
        private final HttpUrl destination;
        private final Headers headers;

        SingleAttempt(AiModelProperties settings) {
            destination = HttpUrl.get(settings.baseUrl() + "/chat/completions");
            // Allow only the configured credentials. Never forward SDK fallback credentials,
            // including any placeholder Authorization header used by its no-auth mode.
            var allowed = new Headers.Builder().add("Accept", "application/json");
            if (!settings.apiKey().isEmpty()) allowed.add("Authorization", "Bearer " + settings.apiKey());
            headers = allowed.build();
            client = new OkHttpClient.Builder().proxy(Proxy.NO_PROXY)
                    .connectTimeout(settings.connectTimeout()).callTimeout(settings.requestTimeout())
                    .readTimeout(settings.requestTimeout()).writeTimeout(settings.requestTimeout())
                    .retryOnConnectionFailure(false).followRedirects(false).followSslRedirects(false)
                    .addNetworkInterceptor(chain -> {
                        var exchange = current.get();
                        if (exchange == null || exchange.sent) throw new IOException("禁止重复发送");
                        exchange.sent = true;
                        // Stop status-based follow-ups (including 503 with Retry-After: 0)
                        // before they reach OkHttp's retry and redirect interceptor.
                        var response = chain.proceed(chain.request());
                        if (response.isSuccessful()) return response;
                        int status = response.code();
                        exchange.error = switch (status) {
                            case 401, 403 -> "MODEL_AUTH_FAILED";
                            case 429 -> "MODEL_RATE_LIMITED";
                            default -> status >= 500 ? "MODEL_UNAVAILABLE" : "MODEL_REQUEST_REJECTED";
                        };
                        response.close();
                        throw new IOException("模型调用失败");
                    }).build();
        }

        @Override public Response intercept(Chain chain) throws IOException {
            var request = chain.request();
            var exchange = current.get();
            if (exchange == null || exchange.started || !destination.equals(request.url()) || !"POST".equals(request.method()))
                throw new IOException("模型调用与配置不符");
            exchange.started = true;
            Response response = client.newCall(request.newBuilder().headers(headers).build()).execute();
            try {
                if (response.body() == null || response.body().source().request(1_048_577)) {
                    exchange.error = "MODEL_INVALID_RESPONSE";
                    throw new IOException("模型响应无效");
                }
                exchange.error = "MODEL_INVALID_RESPONSE";
                return response;
            } catch (IOException | RuntimeException failure) {
                response.close();
                throw failure;
            }
        }
    }
}
