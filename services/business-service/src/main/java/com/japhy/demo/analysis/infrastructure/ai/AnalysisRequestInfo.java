package com.japhy.demo.analysis.infrastructure.ai;

import com.japhy.demo.analysis.application.AnalysisInput;
import java.io.IOException;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.ResourcePropertySource;
import tools.jackson.databind.JsonNode;

/** Offline administrative preview. No application context, database or model client. */
public final class AnalysisRequestInfo {
    private AnalysisRequestInfo() {}

    public static void main(String[] args) {
        try {
            if (args.length != 1) throw new IllegalArgumentException();
            var environment = new StandardEnvironment();
            environment.getPropertySources().addLast(new ResourcePropertySource("classpath:application.properties"));
            var settings = AiModelProperties.read(environment, true);
            var prompts = AnalysisPromptFactory.load(settings.responseFormat());
            AnalysisInput input = sample(args[0]);
            System.out.println("configDigest=" + settings.digest());
            System.out.println("inputDigest=" + prompts.inputDigest(input));
            System.out.println("inputBytes=" + prompts.inputBytes(input));
        } catch (IOException | RuntimeException invalid) {
            throw new IllegalArgumentException("请核对内置采集编号、模型地址、模型名称和执行参数");
        }
    }

    static AnalysisInput sample(String captureId) throws IOException {
        var data = AnalysisPromptFactory.JSON.readTree(
                new ClassPathResource("offline/seed_all.json").getContentAsByteArray());
        for (JsonNode capture : data.get("collection_records")) {
            if (!captureId.equals(capture.get("capture_id").asString()) || !capture.get("payload_valid").asBoolean())
                continue;
            for (JsonNode asset : data.get("assets")) {
                if (capture.get("asset_id").equals(asset.get("asset_id")))
                    return new AnalysisInput(asset.get("asset_name").asString(), capture.get("question").asString(),
                            capture.get("raw_answer").asString(), capture.get("source_url").asString());
            }
        }
        throw new IllegalArgumentException("无有效内置采集");
    }
}
