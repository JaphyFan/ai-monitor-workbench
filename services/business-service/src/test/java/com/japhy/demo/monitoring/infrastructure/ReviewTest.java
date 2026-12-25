package com.japhy.demo.monitoring.infrastructure;

import com.japhy.demo.analysis.Results.Checked;
import com.japhy.demo.analysis.domain.Evidence;
import java.nio.charset.StandardCharsets;
import java.util.Comparator;
import java.util.Map;
import java.util.stream.Collectors;

import com.japhy.demo.audit.Review;
import com.japhy.demo.audit.Reports;
import com.japhy.demo.audit.domain.Correction;
import com.japhy.demo.workbench.domain.DeliverySchedule;
import com.japhy.demo.monitoring.Catalog.*;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ReviewTest {
    private static final LocalDateTime START=LocalDateTime.parse("2026-10-10T08:00");
    private static final Task TASK=new Task("k","p","b","t","i","platform",START.toLocalDate(),"q",START.plusDays(2).withHour(12));

    @Test void reconciliationComparesRatesAtFourDecimalPlacesAndPreservesTheReportedValue() {
        var raw=new Report("b","platform",START.toLocalDate(),3,3,0.6666667,START);
        assertTrue(new Review.Reconciliation(raw,3,3,2).difference().isEmpty());
        var difference=new Review.Reconciliation(raw,4,3,2).difference().orElseThrow();
        assertEquals(0.6666667,difference.reportedRate());
        assertEquals(0.6667,difference.actualRate());
    }

    @Test void reconciliationRoundsHalfUpOnBothSidesOfTheComparison() {
        var atHalf=new Report("b","platform",START.toLocalDate(),3,3,0.66665,START);
        assertTrue(new Review.Reconciliation(atHalf,3,3,2).difference().isEmpty());
        var belowHalf=new Report("b","platform",START.toLocalDate(),3,3,0.6666499,START);
        assertTrue(new Review.Reconciliation(belowHalf,3,3,2).difference().isPresent());
        var exactRatio=new Report("b","platform",START.toLocalDate(),32,32,0.0313,START);
        assertTrue(new Review.Reconciliation(exactRatio,32,32,1).difference().isEmpty());
    }

    @Test void reconciliationDistinguishesNoCompletedAnswersFromZeroMentions() {
        var absent=new Report("b","platform",START.toLocalDate(),1,0,null,START);
        assertTrue(new Review.Reconciliation(absent,1,0,0).difference().isEmpty());
        var zero=new Report("b","platform",START.toLocalDate(),1,0,0.0,START);
        var difference=new Review.Reconciliation(zero,1,0,0).difference().orElseThrow();
        assertEquals(0.0,difference.reportedRate());
        assertNull(difference.actualRate());
    }

    @Test void correctionRequiresMatchingPreviewAndKeepsPriorEditions() {
        var token="a".repeat(64);
        var stale="b".repeat(64);
        var reason="已核对";
        Correction.validate("confirm",token);
        assertThrows(IllegalArgumentException.class,()->Correction.validate("confirm",""));
        assertThrows(IllegalArgumentException.class,()->Correction.validate("recalculate",token));
        assertThrows(IllegalArgumentException.class,()->Correction.validate("confirm","z".repeat(64)));
        var raw=new Report("b","platform",START.toLocalDate(),1,1,0.0,START);
        var difference=new Review.Reconciliation(raw,1,0,0).difference().orElseThrow();
        assertNull(difference.actualRate());
        assertTrue(new Review.Reconciliation(raw,1,1,0).difference().isEmpty());
        var prior=new Reports.History(new Reports.Edition("1","2026-12-25T00:00:00Z",
                Correction.RULE-1,reason,difference),stale);
        assertTrue(Correction.shouldAppend(List.of(prior),token,token));
        assertThrows(IllegalStateException.class,()->Correction.shouldAppend(List.of(prior),stale,token));
        var saved=new Reports.History(new Reports.Edition("2","2026-12-25T00:01:00Z",
                Correction.RULE,reason,difference),token);
        assertFalse(Correction.shouldAppend(List.of(saved,prior),token,token));
        assertThrows(IllegalStateException.class,()->Correction.shouldAppend(List.of(saved),stale,token));
    }

    private Attempt attempt(int n,String state,int start,Integer finish,String action,String error) {
        return new Attempt("a"+n,null,"k",n,state,START.plusMinutes(start),
                finish==null?null:START.plusMinutes(finish),error,action,"","","",null);
    }

    private Review.Scan scan(int minute,Attempt... attempts) {
        var at=START.plusMinutes(minute);
        var data=new Data(List.of(TASK),List.of(attempts),List.of(),Set.of("k"));
        return Review.scan(new Review.Scope("","",TASK.business_date(),TASK.business_date()),at,
                Review.details(data,List.of(),at),List.of());
    }

    @Test void checksOfflinePlanWithoutDatabase() throws Exception {
        Input input;
        try(var stream=getClass().getResourceAsStream("/offline/seed_all.json")) {
            assertNotNull(stream);
            input=ImportReader.read(new String(stream.readAllBytes(),StandardCharsets.UTF_8)).input();
        }
        var attempts=input.task_attempts().stream().sorted(Comparator.comparingLong(Attempt::attempt_no))
                .map(a->new Attempt(a.attempt_id(),a.attempt_code(),a.task_key(),a.attempt_no(),a.state(),a.queued_at(),
                        a.finished_at(),a.error_code(),"seed","","","",null)).toList();
        var captures=input.collection_records().stream().collect(Collectors.toMap(Capture::capture_id,c->c));
        var versions=input.analysis_results().stream()
                .sorted(Comparator.comparing(Result::analyzed_at).thenComparingLong(Result::result_version))
                .map(v->new Checked(v,Evidence.check(captures.get(v.capture_id()),v))).toList();
        var data=new Data(input.expected_tasks(),attempts,input.collection_records(),
                input.recovery_fixtures().stream().map(Fixture::task_key).collect(Collectors.toSet()));
        var at=LocalDateTime.parse("2026-10-15T09:00");
        var details=Review.details(data,versions,at);
        var scan=Review.scan(new Review.Scope("","",START.toLocalDate(),at.toLocalDate()),at,details,List.of());
        assertEquals(144,scan.total());
        assertEquals(100,details.stream().filter(d->d.row().effective()).count());
        assertEquals(44,scan.missing());
        assertEquals(8,scan.duplicates());
        assertEquals(4,scan.evidence());
        assertEquals(2,scan.citations());
        assertEquals(Map.of("任务缺失",12L,"采集失败",8L,"分析失败",8L,"排队超时",6L,"执行卡住",6L,
                "缺少结果",3L,"引用不匹配",1L),scan.issues().stream().filter(i->!i.problem().isEmpty())
                .collect(Collectors.groupingBy(Review.Issue::problem,Collectors.counting())));
    }

    @Test void noonAndDeliveryChecksAreChronologicalEvenForSparseBusinessDays() {
        var day=TASK.business_date();
        assertEquals(List.of(day.plusDays(1).atTime(12,0),day.plusDays(2).atTime(9,0),
                        day.plusDays(2).atTime(12,0),day.plusDays(3).atTime(9,0),
                        day.plusDays(5).atTime(12,0),day.plusDays(6).atTime(9,0)),
                DeliverySchedule.inspections(List.of(day,day.plusDays(1),day.plusDays(4))).toList());
    }

    @Test void forwardOnlyScheduleIgnoresFutureHistoryAndProtectsVisibleFailures() {
        var day=TASK.business_date();
        var at=day.plusDays(1).atTime(4,0);
        assertTrue(DeliverySchedule.analyses(List.of(day),at.minusMinutes(1),at.minusSeconds(1)).isEmpty());
        assertEquals(List.of(at),DeliverySchedule.analyses(List.of(day),at.minusSeconds(1),at));
        assertTrue(DeliverySchedule.analyses(List.of(day),at,at.plusDays(1)).isEmpty());
        assertTrue(DeliverySchedule.analyses(List.of(day),at.plusDays(1),at).isEmpty());
        var capture=new Capture("c","k","p","platform",day,"i","q","answer","",START,200,true);
        var data=new Data(List.of(TASK),List.of(),List.of(capture),Set.of());
        assertTrue(DeliverySchedule.needsAnalysis(Review.detail(TASK,data,List.of(),at)));
        var later=new Data(data.tasks(),List.of(attempt(1,"completed",1440,1455,"seed","")),data.captures(),Set.of());
        var snapshot=Review.detail(TASK,later,List.of(),at);
        assertTrue(snapshot.row().readOnly());
        assertTrue(DeliverySchedule.needsAnalysis(snapshot));
        for(var attempt:List.of(attempt(1,"running",0,null,"seed","WORKER_STALE"),
                attempt(1,"analysis_failed",0,10,"seed","MODEL_TIMEOUT"),
                attempt(1,"completed",0,1600,"seed",""),attempt(1,"completed",0,30,"parse",""))) {
            var history=new Data(data.tasks(),List.of(attempt),data.captures(),Set.of());
            assertFalse(DeliverySchedule.needsAnalysis(Review.detail(TASK,history,List.of(),at)));
        }
    }

    @Test void onlyTheLatestVisibleAttemptCanTriggerATimeoutRetry() {
        var queued=attempt(1,"queued",0,null,"seed","QUEUE_DELAY");
        var stale=attempt(2,"running",10,null,"seed","WORKER_STALE");
        var completed=attempt(3,"completed",20,25,"seed","");
        var at=TASK.analysis_due_at().minusHours(3);
        var capture=new Capture("c","k","p","platform",TASK.business_date(),"i","q","answer",
                "https://example.test",START.plusMinutes(23),200,true);
        var data=new Data(List.of(TASK),List.of(queued,stale,completed),List.of(capture),Set.of("k"));
        var detail=Review.detail(TASK,data,List.of(),at);
        assertEquals("缺少结果",detail.row().problem());
        assertEquals("parse",detail.row().action());
        assertEquals(3,detail.attempts().size());
        var stalled=scan(49*60,queued,stale).issues().getFirst();
        assertEquals("执行卡住",stalled.problem());
        assertTrue(stalled.warnings().contains("重复执行"));
    }

    @Test void detectsOverlapOrRedeliveryOncePerVisibleTask() {
        var first=attempt(1,"completed",0,10,"seed","");
        var next=attempt(2,"running",12,null,"seed","");
        assertEquals(0,scan(11,first,next).duplicates());
        assertEquals(1,scan(15,first,next).duplicates());
        assertEquals(1,scan(15,attempt(1,"running",0,null,"seed",""),next).duplicates());
        assertEquals(1,scan(15,attempt(1,"analysis_failed",0,14,"seed",""),next,
                attempt(3,"running",13,null,"seed","CONCURRENT_ATTEMPT")).duplicates());
        assertEquals(1,scan(15,attempt(1,"analysis_failed",0,14,"seed",""),next).duplicates());
        assertEquals(1,scan(15,attempt(1,"completed",0,10,"seed","REPLAY_DUPLICATE")).duplicates());
    }

    @Test void excludesSequentialRetriesAndExplicitRecovery() {
        var retry=attempt(2,"completed",10,12,"seed","");
        assertEquals(0,scan(15,attempt(1,"collection_failed",0,10,"seed",""),retry).duplicates());
        for(String action:List.of("retry","collect","parse"))
            assertEquals(0,scan(15,retry,attempt(3,"queued",14,null,action,"")).duplicates());
        var recovering=scan(15,attempt(1,"running",0,null,"seed","WORKER_STALE"),
                attempt(2,"queued",12,null,"retry",""));
        assertEquals(0,recovering.duplicates());
        assertEquals("恢复中",recovering.issues().getFirst().problem());
    }
}
