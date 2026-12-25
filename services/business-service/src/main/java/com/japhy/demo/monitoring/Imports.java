package com.japhy.demo.monitoring;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.monitoring.domain.Merge;
import com.japhy.demo.monitoring.domain.Plan;
import java.time.*;
import java.util.*;
import java.util.stream.Stream;

/** Each submitted file has its own plan. A union of plans need not be rectangular. */
public final class Imports {
    private Imports() {}
    public record Skip(String section,String key,String reason) {}
    public record Count(String section,int total,int added) {}
    public record Preview(long revision,String digest,String error,int planned,String from,String to,
                          int added,List<Skip> skipped,List<Count> counts) {
        public static Preview invalid(long revision,String problem) {
            return new Preview(revision,"",problem,0,"","",0,List.of(),List.of());
        }
    }
    public record Change(Input combined,Input added,Preview preview) {}

    public static Catalog.Package packageOf(Input input,String digest) {
        var days=Stream.concat(input.expected_tasks().stream().map(Task::business_date),
                input.metric_snapshots().stream().map(Report::business_date)).distinct().sorted().toList();
        return new Catalog.Package(input,days,digest);
    }

    public static LocalDateTime analysisStart(LocalDate day) {
        return day.plusDays(1).atTime(4,0);
    }

    public static List<LocalDateTime> moments(List<LocalDate> days, Stream<LocalDateTime> reports) {
        // An incremental import must not remove an earlier day's inspection or deadline.
        var schedule=days.stream().flatMap(day->Stream.of(day.atTime(12,0),
                analysisStart(day),day.plusDays(1).atTime(9,0),day.plusDays(2).atTime(9,0)));
        return Stream.concat(reports, schedule)
                .flatMap(t->Stream.of(t,t.toLocalDate().atTime(12,0))).distinct().sorted().toList();
    }

    public static Change prepare(Input old,Catalog.Package file,Data history,List<Result> versions,long revision) {
        var d=file.input();
        Plan.generate(d,file.dates());
        var merge=Merge.apply(old,d,history,versions);
        var a=merge.added();
        var counts=List.of(
            new Count("connectors",d.connectors().size(),a.connectors().size()),
            new Count("assets",d.assets().size(),a.assets().size()),
            new Count("intents",d.intents().size(),a.intents().size()),
            new Count("expected_tasks",d.expected_tasks().size(),a.expected_tasks().size()),
            new Count("task_attempts",d.task_attempts().size(),a.task_attempts().size()),
            new Count("collection_records",d.collection_records().size(),a.collection_records().size()),
            new Count("analysis_results",d.analysis_results().size(),a.analysis_results().size()),
            new Count("metric_snapshots",d.metric_snapshots().size(),a.metric_snapshots().size()),
            new Count("recovery_fixtures",d.recovery_fixtures().size(),a.recovery_fixtures().size()));
        var skips=merge.skipped().stream().map(s->new Skip(s.section(),s.key(),s.reason())).toList();
        return new Change(merge.combined(),a,new Preview(revision,file.digest(),"",d.expected_tasks().size(),
                file.dates().getFirst().toString(),file.dates().getLast().toString(),
                counts.stream().mapToInt(Count::added).sum(),skips,counts));
    }
}
