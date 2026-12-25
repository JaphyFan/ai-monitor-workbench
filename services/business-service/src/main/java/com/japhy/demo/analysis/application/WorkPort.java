package com.japhy.demo.analysis.application;

import com.japhy.demo.analysis.Playback.Invocation;
import com.japhy.demo.analysis.domain.AnalysisDraft;
import com.japhy.demo.monitoring.Catalog.Result;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface WorkPort {
    record Lease(String operation, int attempt, String mode) {
        public boolean live() { return "live".equals(mode); }
    }
    record Binding(String inputDigest, String configDigest, String responseFormat) {
        public static final String PROMPT_VERSION = "answer-analysis/v5";
    }
    record Call(String state, Binding binding, LocalDateTime observedAt, AnalysisDraft draft, String model) {}

    void enqueue(String operation, String mode, Binding binding, LocalDateTime observedAt);
    List<Invocation> invocations(List<String> attempts);
    long pending();
    Optional<Lease> claim();
    Call call(String operation);
    void reserve(Lease lease, Duration timeout);
    boolean maySend(Lease lease, Duration timeout);
    void recordOutcome(Lease lease, AnalysisOutcome outcome, long durationMs);
    long nextVersion(String task);
    void save(Result result, int generation, String problem, String model);
    void release(Lease lease, String state, String draft);
}
