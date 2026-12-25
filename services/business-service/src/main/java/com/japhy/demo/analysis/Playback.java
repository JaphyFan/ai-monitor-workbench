package com.japhy.demo.analysis;

import com.japhy.demo.monitoring.Catalog.Attempt;
import com.japhy.demo.monitoring.Catalog.Capture;
import java.util.List;

/** The workbench can select a mode, but never a provider or an external destination. */
public interface Playback {
    record ScheduledFinished(java.time.LocalDateTime scheduledAt) {}
    record Status(String liveState, String liveModel, String liveIssue) {}
    record LiveOption(String captureId, boolean allowed, String reason) {}
    record Invocation(String attemptId, String mode, String model, Long durationMs) {}
    final class NotAllowed extends RuntimeException {}

    Status status();
    List<LiveOption> options(List<Capture> captures);
    List<Invocation> invocations(List<Attempt> attempts);
    void enqueue(String id, String mode, Capture capture);
}
