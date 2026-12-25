package com.japhy.demo.monitoring;

import static com.japhy.demo.monitoring.Catalog.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface Monitoring {
    Settings settings();
    Input seed(List<Result> results, List<Report> reports);
    boolean hasTasks(LocalDate through);
    String assetName(String id);
    String taskForAttempt(String id);
    Batch batch(boolean lock);
    record Recorded(int generation, List<String> request, boolean success, String message, String scanId) {}
    Optional<Recorded> receipt(UUID id);
    record ImportStats(Long revision, int added, int skipped) {}
    void record(UUID id, Recorded receipt, ImportStats stats);
    Catalog.Package upload(String file,boolean demo);
    void publish(Imports.Change change,LocalDateTime at,long revision);
    Data recovered();
    Data history(String task);
    Data history(String asset,String platform,LocalDate from,LocalDate to);
    record ScheduleState(long imported, long scheduled, boolean pending) {}
    ScheduleState scheduleState(LocalDateTime through);
    void schedule(String id, String key, String capture, LocalDateTime at);
    void changeClock(LocalDateTime at);
    boolean busy();
    void begin(String id, String key, String action, String before, String capture, String mode);
    Capture collect(String id, Task task);
    Fixture fixture(String key);
    void phase(String id, String phase);
    void finish(String id, String error, String after, Long version);
}
