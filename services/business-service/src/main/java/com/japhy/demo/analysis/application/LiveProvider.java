package com.japhy.demo.analysis.application;

import java.time.Duration;

public interface LiveProvider extends AnalysisDraftProvider {
    String model();
    String baseUrl();
    String protocol();
    String responseFormat();
    int maxOutputTokens();
    Duration requestTimeout();
    String configDigest();
    String inputDigest(AnalysisInput input);
    int inputBytes(AnalysisInput input);
}
