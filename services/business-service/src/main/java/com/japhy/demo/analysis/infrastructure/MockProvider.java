package com.japhy.demo.analysis.infrastructure;

import com.japhy.demo.analysis.application.DraftProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Component
public class MockProvider implements DraftProvider {
    public MockProvider(@Value("classpath:prompts/evidence.txt") Resource prompt) throws IOException {
        if (prompt.getContentAsString(StandardCharsets.UTF_8).isBlank()) {
            throw new IllegalStateException("Missing evidence instruction");
        }
    }

    @Override
    public Draft analyze(String sample) {
        return new Draft(sample.lines().filter(line -> !line.isBlank()).findFirst().orElse(""));
    }
}
