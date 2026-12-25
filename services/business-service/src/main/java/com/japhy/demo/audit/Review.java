package com.japhy.demo.audit;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.analysis.Results.Checked;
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
    public record Reconciliation(Report report,int planned,int completed,int mentions) {}
    public record Scan(String scope,String time,int total,int missing,int duplicates,int evidence,int citations,
                       int checked,List<Difference> differences,List<Issue> issues) {}

    public static Detail detail(Task t,Data data,List<Checked> results,LocalDateTime now) {
        String key=t.task_key();
        var all=data.attempts().stream().filter(a->a.task_key().equals(key)).toList();
        var attempts=all.stream().filter(a->!a.queued_at().isAfter(now))
                .map(a->a.finished_at()!=null && a.finished_at().isAfter(now)
                    ?new Attempt(a.attempt_id(),key,a.attempt_no(),"running",a.queued_at(),null,"",a.action(),"","","",null):a).toList();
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
        if(attempts.stream().anyMatch(a->List.of("CONCURRENT_ATTEMPT","REPLAY_DUPLICATE").contains(a.error_code())))
            warnings.add("重复执行");
        visible.stream().map(Checked::problem).filter(s->!s.isEmpty()).forEach(warnings::add);
        boolean past=warnings.contains("重复执行") || done&&!warnings.isEmpty();
        for(var a:attempts) {
            if(a.action().equals("seed") || a.finished_at()==null) continue;
            if(a.state().equals("failed")) { warnings.add("历史处理失败");past=true; }
            else if(!a.before_state().equals("有效完成")) {warnings.add("曾恢复");past=true;}
        }
        String state=last==null?"none":last.state();
        String issue="";
        if(!done) {
            if(busy) issue="恢复中";
            else if(state.equals("failed")) issue=last.before_state();
            else if(state.equals("collection_failed")) issue="采集失败";
            else if(state.equals("analysis_failed")) issue="分析失败";
            else if(!visible.isEmpty()) issue=visible.getLast().problem();
            else if(inspect) {
                if(last==null) issue="任务缺失";
                else if(attempts.stream().anyMatch(a->a.error_code().equals("QUEUE_DELAY"))) issue="排队超时";
                else if(attempts.stream().anyMatch(a->a.error_code().equals("WORKER_STALE"))) issue="执行卡住";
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
        int missing=0,duplicates=0,evidence=0,citations=0;
        for (var detail:details) {
            Row row=detail.row();
            if (row.problem().isEmpty() && row.warnings().isEmpty()) continue;
            if (!row.problem().isEmpty()) missing++;
            duplicates+=Collections.frequency(row.warnings(),"重复执行");
            evidence+=Collections.frequency(row.warnings(),"证据不符");
            citations+=Collections.frequency(row.warnings(),"引用不匹配");
            issues.add(new Issue(row.key(),row.problem(),row.warnings(),
                    detail.attempts().stream().map(Attempt::attempt_id).toList(),
                    detail.versions().stream().map(v->v.value().result_id()).toList()));
        }
        for (var counts:reports) {
            var m=counts.report();
            int n=counts.completed();
            Double rate=n==0?null:Math.round(10000.0*counts.mentions()/n)/10000.0;
            if (counts.planned()!=m.expected_tasks() || n!=m.reported_completed() || !Objects.equals(rate,m.reported_mention_rate())) {
                differences.add(new Difference(m.brand_id(),m.platform(),m.business_date().toString(),m.generated_at().toString(),
                        m.expected_tasks(),counts.planned(),m.reported_completed(),n,m.reported_mention_rate(),rate));
            }
        }
        return new Scan(range.label(),time.toString(),details.size(),missing,duplicates,evidence,citations,
                reports.size(),List.copyOf(differences),List.copyOf(issues));
    }
}
