package com.japhy.demo.workbench.domain;

import com.japhy.demo.audit.Review.Detail;
import com.japhy.demo.monitoring.Imports;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Stream;

public final class DeliverySchedule {
    private DeliverySchedule() {}

    // Only forward clock commands advance the simulation. Never iterate empty calendar days.
    public static List<LocalDateTime> analyses(List<LocalDate> days, LocalDateTime previous, LocalDateTime target) {
        return days.stream().map(Imports::analysisStart)
                .filter(at -> at.isAfter(previous) && !at.isAfter(target)).toList();
    }

    // A delivery check for the previous business day precedes today's noon check.
    public static Stream<LocalDateTime> inspections(List<LocalDate> days) {
        return days.stream().flatMap(day -> Stream.of(day.plusDays(1).atTime(12,0),
                day.plusDays(2).atTime(9,0))).distinct().sorted();
    }

    public static boolean needsAnalysis(Detail task) {
        var row = task.row();
        // Manual replay stays read-only. Automatic analysis uses only facts visible at 04:00.
        if (!row.collected() || row.analyzed() || !row.problem().isEmpty()) return false;
        // An imported failure, unfinished attempt or a previous local run requires explicit handling.
        return task.attempts().isEmpty() || task.attempts().stream().allMatch(a ->
                "seed".equals(a.action()) && "completed".equals(a.state()) && a.finished_at()!=null
                        && a.error_code().isEmpty() && a.attempt_no()<9_007_199_254_740_991L);
    }
}
