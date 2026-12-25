package com.japhy.demo.analysis.application;

import com.japhy.demo.analysis.domain.AnalysisDraft;

public record AnalysisOutcome(AnalysisDraft draft, String error, String model, Long inputTokens, Long outputTokens) {
    public AnalysisOutcome {
        if (error == null || error.isEmpty() != (draft != null))
            throw new IllegalArgumentException("解析结果与错误状态不一致");
    }
}
