package com.japhy.demo.audit;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.analysis.Results.Checked;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.time.*;
import java.util.*;

public final class Review {
    private Review() {}
    public record Scope(String asset,String platform,LocalDate from, LocalDate to) {
        public Scope {
            if(asset==null || platform==null || from==null || to==null || from.isAfter(to))
                throw new IllegalArgumentException("无效日期范围");
        }
        public boolean dates(String p,LocalDate day){
            return (platform.isEmpty() || platform.equals(p)) && !day.isBefore(from) && !day.isAfter(to);
        }
        public String label() {
            return "Scope[asset="+asset+", platform="+platform+", from="+from+", to="+to+"]";
        }
    }
    public record Row(String key,String asset,String brand,String platform,String day,String due,
                      String delivery,String first,String problem,String action,String state,int attempts,
                      boolean executed,boolean collected,boolean analyzed,boolean effective,
                      boolean mentioned,boolean recommended,List<String> domains,List<String> risks,
                      List<String> warnings,boolean past,boolean busy,boolean readOnly,long version,String capture) {}
    public record Detail(Row row,List<Attempt> attempts,List<Capture> captures,List<Checked> versions) {}
    public record Difference(String brand,String platform,String day,String at,int expected,int actualExpected,
                             int reported,int actual,Double reportedRate,Double actualRate) {}
    public record Issue(String key,String problem,List<String> warnings,List<String> attemptIds,List<String> resultIds) {}
    public record Reconciliation(Report report,int planned,int completed,int mentions) {
        private static final int RATE_SCALE=4;

        public Optional<Difference> difference() {
            Double raw=report.reported_mention_rate();
            BigDecimal reported=raw==null?null:BigDecimal.valueOf(raw).setScale(RATE_SCALE,RoundingMode.HALF_UP);
            BigDecimal actual=completed==0?null:BigDecimal.valueOf(mentions)
                    .divide(BigDecimal.valueOf(completed),RATE_SCALE,RoundingMode.HALF_UP);
            if (planned==report.expected_tasks() && completed==report.reported_completed()
                    && Objects.equals(actual,reported)) return Optional.empty();
            return Optional.of(new Difference(report.brand_id(),report.platform(),report.business_date().toString(),
                    report.generated_at().toString(),report.expected_tasks(),planned,report.reported_completed(),
                    completed,raw,actual==null?null:actual.doubleValue()));
        }
    }
    public record Scan(String scope,String time,int total,int missing,int duplicates,int evidence,int citations,
                       int checked,List<Difference> differences,List<Issue> issues) {}

    // Only imported deliveries compete with one another. Recovery and review are explicit actions.
    private static boolean duplicateExecution(List<Attempt> attempts) {
        var deliveries=attempts.stream().filter(a->"seed".equals(a.action()))
                .sorted(Comparator.comparing(Attempt::queued_at).thenComparingLong(Attempt::attempt_no)).toList();
        LocalDateTime end=null;
        boolean completed=false;
        for(var a:deliveries) {
            if("CONCURRENT_ATTEMPT".equals(a.error_code()) || "REPLAY_DUPLICATE".equals(a.error_code()))
                return true;
            if(completed || (end!=null && a.queued_at().isBefore(end))) return true;
            completed="completed".equals(a.state());
            end=a.finished_at();
            if(end==null && ("running".equals(a.state()) || "queued".equals(a.state())))
                end=LocalDateTime.MAX;
        }
        return false;
    }

    public static Detail detail(Task t,Data data,List<Checked> results,LocalDateTime now) {
        String key=t.task_key();
        var all=data.attempts().stream().filter(a->a.task_key().equals(key)).toList();
        var attempts=all.stream().filter(a->!a.queued_at().isAfter(now))
                .map(a->a.finished_at()!=null && a.finished_at().isAfter(now)
                    ?new Attempt(a.attempt_id(),a.attempt_code(),key,a.attempt_no(),"running",a.queued_at(),null,"",a.action(),"","","",null):a).toList();
        var records=data.captures().stream().filter(c->c.task_key().equals(key)).toList();
        var captures=records.stream().filter(c->!c.captured_at().isAfter(now)).toList();
        var versions=results.stream().filter(v->v.value().task_key().equals(key)).toList();
        var visible=versions.stream().filter(v->!v.value().analyzed_at().isAfter(now)).toList();
        var valid=visible.stream().filter(v->v.problem().isEmpty()).map(Checked::value).toList();
        boolean future=all.size()!=attempts.size() || records.size()!=captures.size() || versions.size()!=visible.size()
            || all.stream().anyMatch(a->a.finished_at()!=null && a.finished_at().isAfter(now));
        boolean done=!valid.isEmpty();
        var current=done?valid.getLast():null;
        var first=done?valid.getFirst().analyzed_at():null;
        var due=t.analysis_due_at();
        boolean inspect=!now.isBefore(due.withHour(9));
        String delivery=done?(first.isBefore(due)?"按时交付":"逾期恢复"):
                !now.isBefore(due)?"已逾期":inspect?"临近截止":"未到交付日";
        var last=attempts.isEmpty()?null:attempts.getLast();
        boolean busy=last!=null && !last.action().equals("seed") && last.finished_at()==null;
        var warnings=new ArrayList<String>();
        if(duplicateExecution(attempts))
            warnings.add("重复执行");
        visible.stream().map(Checked::problem).filter(s->!s.isEmpty()).forEach(warnings::add);
        boolean past=warnings.contains("重复执行") || done&&!warnings.isEmpty();
        for(var a:attempts) {
            if(a.action().equals("seed") || a.finished_at()==null) continue;
            if(a.state().equals("failed")) { warnings.add("历史处理失败");past=true; }
            else if("有效完成".equals(a.after_state()) && !a.scheduled() && !a.before_state().equals("有效完成")) {warnings.add("曾恢复");past=true;}
        }
        String state=last==null?"none":last.state();
        String issue="";
        if(!done) {
            if(busy) issue=last.scheduled()?"":"恢复中";
            else if(state.equals("failed")) issue=last.scheduled()?"分析失败":last.before_state();
            else if(state.equals("collection_failed")) issue="采集失败";
            else if(state.equals("analysis_failed")) issue="分析失败";
            else if(!visible.isEmpty()) issue=visible.getLast().problem();
            else if(inspect) {
                // Concurrent duplicate deliveries do not supersede the original worker's timeout.
                var currentAttempt=attempts.reversed().stream()
                        .filter(a->!"CONCURRENT_ATTEMPT".equals(a.error_code())).findFirst().orElse(last);
                if(last==null) issue="任务缺失";
                else if("QUEUE_DELAY".equals(currentAttempt.error_code())) issue="排队超时";
                else if("WORKER_STALE".equals(currentAttempt.error_code())) issue="执行卡住";
                else issue="缺少结果";
            }
        }
        // The database requires a nonblank answer. List reads omit its content.
        var good=captures.stream().filter(Capture::payload_valid).toList();
        String cap=good.isEmpty()?"":good.getLast().capture_id();
        String action=busy||future?"":switch(issue){
            case "任务缺失","采集失败"->"collect";
            case "排队超时","执行卡住"->"retry";
            case ""->done?"parse":"";
            default->cap.isEmpty()?"":"parse";
        };
        if((action.equals("collect") || action.equals("retry")) && !data.fixtureKeys().contains(key)){
            action="";
            warnings.add("缺少离线补采样本");
        }
        var domains=done?current.citation_urls().stream().map(u->URI.create(u).getHost())
                .filter(Objects::nonNull).map(s->s.toLowerCase(Locale.ROOT)).distinct().toList():List.<String>of();
        var row=new Row(key,t.asset_id(),t.brand_id(),t.platform(),t.business_date().toString(),due.toString(),
                delivery,done?first.toString():"",issue,action,state,attempts.size(),
                attempts.stream().anyMatch(a->!a.state().equals("queued")),!good.isEmpty(),!visible.isEmpty(),
                done,done&&current.brand_mentioned(),done&&current.recommended(),domains,
                done?current.risk_flags():List.of(),warnings,past,busy,future,done?current.result_version():0,cap);
        return new Detail(row,attempts,captures,visible);
    }

    // Group each history once. Attempt and version order comes from the ordered reads.
    public static List<Detail> details(Data data,List<Checked> versions,LocalDateTime at) {
        var attempts=data.attempts().stream().collect(java.util.stream.Collectors.groupingBy(Attempt::task_key));
        var captures=data.captures().stream().collect(java.util.stream.Collectors.groupingBy(Capture::task_key));
        var results=versions.stream().collect(java.util.stream.Collectors.groupingBy(v->v.value().task_key()));
        return data.tasks().stream().map(t->{
            String key=t.task_key();
            Data history=new Data(List.of(t),attempts.getOrDefault(key,List.of()),
                    captures.getOrDefault(key,List.of()),data.fixtureKeys());
            return detail(t,history,results.getOrDefault(key,List.of()),at);
        }).toList();
    }

    public static Scan scan(Scope range,LocalDateTime time,List<Detail> details,List<Reconciliation> reports) {
        List<Issue> issues=new ArrayList<>();
        List<Difference> differences=new ArrayList<>();
        for (var detail:details) {
            Row row=detail.row();
            if (row.problem().isEmpty() && row.warnings().isEmpty()) continue;
            issues.add(new Issue(row.key(),row.problem(),row.warnings(),
                    detail.attempts().stream().map(Attempt::attempt_id).toList(),
                    detail.versions().stream().map(v->v.value().result_id()).toList()));
        }
        for (var counts:reports) counts.difference().ifPresent(differences::add);
        return summarize(range,time.toString(),details.size(),reports.size(),differences,issues);
    }

    public static Scan project(Scan original,Scope range,Set<String> tasks,int checked) {
        var issues=original.issues().stream().filter(i->tasks.contains(i.key())).toList();
        var differences=original.differences().stream()
                .filter(d->range.asset().isEmpty() || range.asset().equals(d.brand()))
                .filter(d->range.dates(d.platform(),LocalDate.parse(d.day()))).toList();
        return summarize(range,original.time(),tasks.size(),checked,differences,issues);
    }

    private static Scan summarize(Scope range,String time,int total,int checked,
                                  List<Difference> differences,List<Issue> issues) {
        int missing=0,duplicates=0,evidence=0,citations=0;
        for(var issue:issues) {
            if(!issue.problem().isEmpty()) missing++;
            duplicates+=Collections.frequency(issue.warnings(),"重复执行");
            evidence+=Collections.frequency(issue.warnings(),"证据不符");
            citations+=Collections.frequency(issue.warnings(),"引用不匹配");
        }
        return new Scan(range.label(),time,total,missing,duplicates,evidence,citations,
                checked,List.copyOf(differences),List.copyOf(issues));
    }
}
