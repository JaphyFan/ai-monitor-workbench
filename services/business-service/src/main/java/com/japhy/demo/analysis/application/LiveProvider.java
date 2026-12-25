package com.japhy.demo.analysis.application;

import java.time.Duration;

public interface LiveProvider extends AnalysisDraftProvider {
    String model();
    String responseFormat();
    Duration requestTimeout();
    String configDigest();
    String inputDigest(AnalysisInput input);
}
