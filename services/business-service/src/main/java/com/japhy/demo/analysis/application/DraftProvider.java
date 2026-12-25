package com.japhy.demo.analysis.application;

public interface DraftProvider {
    record Draft(String evidence) {}
    Draft analyze(String sample) throws Exception;
}
