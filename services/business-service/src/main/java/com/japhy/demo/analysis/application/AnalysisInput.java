package com.japhy.demo.analysis.application;

public record AnalysisInput(String targetName, String question, String rawAnswer, String sourceUrl) {
    @Override public String toString() { return "AnalysisInput[redacted]"; }
}
