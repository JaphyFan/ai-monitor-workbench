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
    default List<Task> plan() {
        var demo=upload("",true);
        return com.japhy.demo.monitoring.domain.Plan.generate(demo.input(),demo.dates());
    }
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
    void changeClock(LocalDateTime at);
    boolean busy();
    void failedImport(String reason);
    void begin(String id, String key, String action, String before, String capture, String mode);
    UUID workspaceId();
    boolean trusted(Task task, Capture capture, String target);
    Capture collect(String id, Task task);
    Fixture fixture(String key);
    void phase(String id, String phase);
    void finish(String id, String error, String after, Long version);
}
