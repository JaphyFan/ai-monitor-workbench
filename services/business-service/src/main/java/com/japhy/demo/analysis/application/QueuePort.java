package com.japhy.demo.analysis.application;

import java.util.Optional;
import java.util.UUID;

public interface QueuePort {
    record Claim(UUID id, int attempt, String sample) {}

    long pending();
    Optional<Claim> claim();
    boolean complete(Claim claim, String evidence);
    boolean retry(Claim claim);
    boolean reject(Claim job);
    boolean cancel(UUID id);
}
