package com.japhy.demo.monitoring.domain;

import static com.japhy.demo.monitoring.Catalog.*;
import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class MergeTest {
    private static final LocalDate DAY = LocalDate.of(2026, 10, 10);
    private static final Data EMPTY = new Data(List.of(), List.of(), List.of(), java.util.Set.of());
    private static final Input ORIGINAL = file("A", "名字", "P", DAY, "1", 1);

    private static Input file(String brand, String name, String platform, LocalDate day, String id, int number) {
        String key = brand + "|" + platform + "|" + day;
        var time = day.atTime(9, 0);
        return new Input(
                List.of(new Source("connector", platform, "offline_fixture", "fixture://test", 1, true)),
                List.of(new Asset(brand, name, brand, name, "example.com", "tenant", true)),
                List.of(new Intent("I" + brand, brand, "问题", "类型", "场景")),
                List.of(new Task(key, brand, brand, "tenant", "I" + brand, platform, day, "问题", time.plusDays(2).withHour(12))),
                List.of(new Attempt("T" + id, null, key, number, "completed", time, time, "", null, null, null, null, null)),
                List.of(new Capture("C" + id, key, brand, platform, day, "I" + brand, "问题", "回答",
                        "https://example.com", time, 200, true)),
                List.of(new Result("R" + id, key, "C" + id, "seed_mock", false, false, List.of(),
                        "回答", "摘要", List.of(), time, number)),
                List.of(new Fixture(key, "回答", "https://example.com")),
                List.of(new Report(brand, platform, day, 1, 1, 0.0, time.plusDays(2))));
    }

    @Test void repeatImportSkipsEveryRowWithoutChangingOriginal() {
        var initial = Merge.apply(null, ORIGINAL, EMPTY, List.of());
        assertEquals(ORIGINAL, initial.added());
        assertTrue(initial.skipped().isEmpty());
        var repeat = Merge.apply(initial.combined(), ORIGINAL, EMPTY, List.of());
        assertEquals(ORIGINAL, repeat.combined());
        assertEquals(9, repeat.skipped().size());
        assertTrue(repeat.skipped().stream().allMatch(s -> s.reason().equals("已有相同记录")));
    }

    @Test void newDaysAndBrandsExtendOnlyTheSuppliedPlan() {
        var next = file("A", "名字", "P", DAY.plusDays(1), "2", 1);
        var more = Merge.apply(ORIGINAL, next, EMPTY, List.of());
        assertEquals(3, more.skipped().size());
        assertEquals(next.expected_tasks(), more.added().expected_tasks());
        var other = file("B", "另一品牌", "P", DAY, "3", 1);
        var combined = Merge.apply(more.combined(), other, EMPTY, List.of());
        assertEquals(other.assets(), combined.added().assets());
        assertEquals(3, combined.combined().expected_tasks().size());
        assertEquals(1, combined.skipped().size());
    }

    @Test void conflictsBlockChildrenAndLeaveNoUnreferencedConfiguration() {
        var renamed = file("A", "不同名字", "P", DAY.plusDays(1), "2", 1);
        var other = file("B", "另一品牌", "Q", DAY, "3", 1); // Existing connector ID, new platform.
        for (var candidate : List.of(renamed, other)) {
            var merge = Merge.apply(ORIGINAL, candidate, EMPTY, List.of());
            assertEquals(ORIGINAL, merge.combined());
            assertEquals(9, merge.skipped().size());
            assertTrue(merge.skipped().stream().anyMatch(s -> s.section().equals("expected_tasks")
                    && s.reason().equals("关联记录冲突")));
        }
    }

    @Test void rejectedBrandCannotLeaveAnInactiveProductBehind() {
        // "Q" reuses P's connector ID. Its brand has no admissible tasks after merging.
        var data = file("B", "新品牌", "Q", DAY, "2", 1);
        var product = new Asset("P2", "产品", "B", "新品牌", "example.com", "tenant", false);
        var candidate = new Input(data.connectors(), List.of(product, data.assets().getFirst()), data.intents(),
                data.expected_tasks(), data.task_attempts(), data.collection_records(), data.analysis_results(),
                data.recovery_fixtures(), data.metric_snapshots());
        Plan.generate(candidate, List.of(DAY));
        var merge = Merge.apply(ORIGINAL, candidate, EMPTY, List.of());
        assertEquals(ORIGINAL, merge.combined());
        assertTrue(merge.skipped().stream().anyMatch(s -> s.key().equals("P2")));
    }

    @Test void inactiveProductCanStillReferenceAnExistingBrand() {
        var product = new Asset("P2", "产品", "A", "名字", "example.com", "tenant", false);
        var candidate = new Input(ORIGINAL.connectors(), List.of(product, ORIGINAL.assets().getFirst()),
                ORIGINAL.intents(), ORIGINAL.expected_tasks(), List.of(), List.of(), List.of(), List.of(), List.of());
        var merge = Merge.apply(ORIGINAL, candidate, EMPTY, List.of());
        assertEquals(List.of(product), merge.added().assets());
    }

    private static Input withWorker(Input data, String worker) {
        return new Input(data.connectors(), data.assets(), data.intents(), data.expected_tasks(), data.task_attempts(),
                data.collection_records(), data.analysis_results(), data.recovery_fixtures(), data.metric_snapshots(),
                Map.of("task_attempts", Map.of(data.task_attempts().getFirst().attempt_id(), Map.of("worker_id", worker))));
    }

    @Test void onlyNewRowsAcquireProvenanceAndKnownValuesCannotBeOverwritten() {
        var first = withWorker(ORIGINAL, "worker-1");
        var old = Merge.apply(ORIGINAL, first, EMPTY, List.of());
        assertEquals(ORIGINAL, old.combined());
        assertTrue(old.skipped().stream().anyMatch(s -> s.key().equals("T1") && s.reason().contains("不同")));
        assertTrue(Merge.apply(first, ORIGINAL, EMPTY, List.of()).skipped().stream()
                .anyMatch(s -> s.key().equals("T1") && s.reason().contains("不同")));
        var conflicting = Merge.apply(first, withWorker(ORIGINAL, "worker-2"), EMPTY, List.of());
        assertTrue(conflicting.skipped().stream().anyMatch(s -> s.key().equals("T1") && s.reason().contains("不同")));
        assertEquals(first, conflicting.combined());
        var next = withWorker(file("A", "名字", "P", DAY.plusDays(1), "2", 1), "worker-2");
        var merged = Merge.apply(first, next, EMPTY, List.of());
        assertEquals(next.metadata(), merged.added().metadata());
        assertEquals("worker-1", merged.combined().meta("task_attempts", "T1").get("worker_id"));
        assertEquals("worker-2", merged.combined().meta("task_attempts", "T2").get("worker_id"));
    }

    @Test void sameTaskAcceptsNewHistoryButKeepsExistingAttemptNumbersAndVersions() {
        var more = file("A", "名字", "P", DAY, "2", 2);
        var accepted = Merge.apply(ORIGINAL, more, EMPTY, List.of());
        assertEquals(6, accepted.skipped().size());
        assertEquals(more.analysis_results(), accepted.added().analysis_results());
        var conflicting = file("A", "名字", "P", DAY, "3", 2);
        var partial = Merge.apply(accepted.combined(), conflicting, EMPTY, List.of());
        assertEquals(conflicting.collection_records(), partial.added().collection_records());
        assertTrue(partial.added().analysis_results().isEmpty());
        assertTrue(partial.added().task_attempts().isEmpty());
        assertEquals(8, partial.skipped().size());
    }

    @Test void recoveryKeysStayReservedWithoutCopyingRecoveryRowsIntoSeed() {
        var restored = file("A", "名字", "P", DAY, "2", 2);
        var history = new Data(ORIGINAL.expected_tasks(), restored.task_attempts(), restored.collection_records(), java.util.Set.of());
        var collision = Merge.apply(ORIGINAL, restored, history, restored.analysis_results());
        assertEquals(ORIGINAL, collision.combined());
        assertEquals(9, collision.skipped().size());
        var newIds = file("A", "名字", "P", DAY, "3", 2);
        var merge = Merge.apply(ORIGINAL, newIds, history, restored.analysis_results());
        assertEquals(ORIGINAL.task_attempts(), merge.combined().task_attempts());
        assertEquals(ORIGINAL.analysis_results(), merge.combined().analysis_results());
        assertEquals(newIds.collection_records(), merge.added().collection_records());
    }
}
