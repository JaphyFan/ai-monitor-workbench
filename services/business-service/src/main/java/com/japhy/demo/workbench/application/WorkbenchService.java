package com.japhy.demo.workbench.application;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.monitoring.Monitoring;
import com.japhy.demo.monitoring.Imports;

import com.japhy.demo.analysis.Playback;
import com.japhy.demo.analysis.Results;
import com.japhy.demo.audit.Inspections;
import com.japhy.demo.audit.Review;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class WorkbenchService {
    public record Command(UUID id,String action,String analysisMode,long revision,String task,String capture,String at,
                          String asset,String platform,String from,String to,boolean fail) {
        boolean validMode() {
            return switch (action) {
                case "parse" -> "mock".equals(analysisMode) || ("live".equals(analysisMode) && !fail);
                case "collect","retry" -> "mock".equals(analysisMode);
                case "check","import","time","inspect" -> "none".equals(analysisMode);
                default -> false;
            };
        }

        List<String> fields() {
            // Preserve stored offline receipts, including the import digest at index 10.
            var fields=new ArrayList<>(List.of(action,Long.toString(revision),task,capture,at,asset,
                    platform,from,to,Boolean.toString(fail)));
            if ("live".equals(analysisMode)) fields.add("live");
            return fields;
        }
    }
    public record Receipt(boolean success,String message,String scanId) {}
    public record TaskDetail(Review.Row row,List<Attempt> attempts,List<Capture> captures,List<Results.Checked> versions,
                             List<Playback.LiveOption> liveOptions,List<Playback.Invocation> invocations) {}
    public record Snapshot(boolean hasData,long revision,String at,List<LocalDateTime> moments,
                           List<LocalDate> dates,List<Source> sources,List<Asset> assets,List<Intent> intents,
                           int planned,int attempts,int captures,int analyses,int reports,int fixtures,
                           List<Review.Row> rows,Review.Scan scan,boolean busy) {}

    private final Monitoring monitoring;
    private final Results results;
    private final Playback playback;
    private final Inspections inspections;
    private final TransactionTemplate tx;

    WorkbenchService(Monitoring monitoring,Results results,Playback playback,Inspections inspections,TransactionTemplate tx) {
        this.monitoring=monitoring;this.results=results;this.playback=playback;this.inspections=inspections;this.tx=tx;
    }

    private Review.Scope scope(Settings pack,String asset,String platform,String from,String to) {
        if(!asset.isEmpty() && pack.assets().stream().noneMatch(a->a.active()&&a.asset_id().equals(asset)))
            throw new IllegalArgumentException("监测对象不可用");
        if(!platform.isEmpty() && pack.sources().stream().noneMatch(p->p.enabled()&&p.platform().equals(platform)))
            throw new IllegalArgumentException("平台不可用");
        return new Review.Scope(asset,platform,from.isEmpty()?pack.dates().getFirst():LocalDate.parse(from),
                to.isEmpty()?pack.dates().getLast():LocalDate.parse(to));
    }

    // V5 could derive a nonstandard time from a custom report. Keep successful
    // observations selectable without changing the current plan's default clock.
    private List<LocalDateTime> moments(Batch batch,Settings settings) {
        var choices=new TreeSet<>(settings.moments());
        choices.add(batch.at());
        choices.addAll(inspections.inspectionMoments(batch));
        return List.copyOf(choices);
    }

    private List<Review.Detail> details(Review.Scope scope,Batch batch) {
        if (scope.from().isAfter(batch.at().toLocalDate())) return List.of();
        var end=scope.to().isBefore(batch.at().toLocalDate())?scope.to():batch.at().toLocalDate();
        var data=monitoring.history(scope.asset(),scope.platform(),scope.from(),end);
        return Review.details(data,results.summaries(data.tasks()),batch.at());
    }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Snapshot read(String asset,String platform,String from,String to,String scanId) {
        var batch=monitoring.batch(false);
        var pack=monitoring.settings();
        var range=scope(pack,asset,platform,from,to);
        boolean hasData=monitoring.hasTasks(batch.at().toLocalDate())
                || inspections.hasReports(batch.at());
        List<Review.Row> rows=hasData ? details(range,batch).stream().map(Review.Detail::row).toList() : List.of();
        // Only the live rows follow ongoing recovery. A scan id always denotes the stored observation.
        Review.Scan scan=hasData && !scanId.isEmpty()
                ? inspections.find(UUID.fromString(scanId),batch,range).orElse(null) : null;
        return new Snapshot(hasData,batch.revision(),batch.at().toString(),moments(batch,pack),
                pack.dates(),pack.sources(),pack.assets(),pack.intents(),pack.planned(),pack.attempts(),pack.captures(),
                pack.analyses(),pack.reports(),pack.fixtures(),rows,scan,monitoring.busy());
    }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Review.Detail detail(String key) {
        var b=monitoring.batch(false);
        var data=monitoring.history(key);
        var task=data.tasks().stream().filter(t->t.task_key().equals(key)&&!t.business_date().isAfter(b.at().toLocalDate()))
                .findFirst().orElseThrow();
        return Review.detail(task,data,results.versions(key),b.at());
    }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public TaskDetail taskDetail(String key) {
        var item=detail(key);
        return new TaskDetail(item.row(),item.attempts(),item.captures(),item.versions(),
                playback.options(item.captures()),playback.invocations(item.attempts()));
    }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Receipt operation(UUID id) {
        var batch=monitoring.batch(false);
        var ack=monitoring.receipt(id)
                .filter(item->item.generation()==batch.generation()).orElseThrow();
        return new Receipt(ack.success(),ack.message(),ack.scanId());
    }

    public record FileRequest(String file,boolean demo) {}
    public record Confirmation(String file,boolean demo,String digest,Command command) {}

    private Imports.Change prepare(Batch batch,com.japhy.demo.monitoring.Catalog.Package file) {
        if(monitoring.busy())throw new IllegalArgumentException("任务处理中，请稍后重新校验");
        var seed=monitoring.seed(results.imported(),inspections.reports());
        return Imports.prepare(seed.empty()?null:seed,file,monitoring.recovered(),results.recovered(),batch.revision());
    }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Imports.Preview preview(FileRequest request) {
        var batch=monitoring.batch(false);
        try {
            return prepare(batch,monitoring.upload(request.file(),request.demo())).preview();
        } catch(IllegalArgumentException e) {
            return Imports.Preview.invalid(batch.revision(),e.getMessage());
        }
    }

    public Receipt confirm(Confirmation request) {
        var c=request.command();
        if(!"import".equals(c.action()) || !List.of(c.task(),c.capture(),c.at(),c.asset(),c.platform(),c.from(),c.to())
                .stream().allMatch(String::isEmpty))throw new IllegalArgumentException();
        var file=monitoring.upload(request.file(),request.demo());
        if(!file.digest().equals(request.digest()))throw new IllegalArgumentException();
        return execute(c,file);
    }

    public Receipt execute(Command c) {
        if("import".equals(c.action()))throw new IllegalArgumentException();
        return execute(c,null);
    }

    private Receipt execute(Command c,com.japhy.demo.monitoring.Catalog.Package file) {
        if(c.id()==null||c.action()==null||c.revision()<0||c.task()==null||c.capture()==null||
            c.asset()==null||c.platform()==null||c.from()==null||c.to()==null||c.at()==null)
            throw new IllegalArgumentException();
        if (!c.validMode()) throw new IllegalArgumentException();
        var fields=c.fields();
        if(fields.stream().anyMatch(s->s.length()>200 || s.indexOf(0)>=0))throw new IllegalArgumentException();
        if(file!=null)fields.add(file.digest());
        return tx.execute(status->{
            Batch b=monitoring.batch(true);
            var previous=monitoring.receipt(c.id());
            if(previous.isPresent()){
                var ack=previous.get();
                if(b.generation()!=ack.generation() || !fields.equals(ack.request()))
                    throw new IllegalStateException("操作标识冲突");
                return new Receipt(ack.success(),ack.message(),ack.scanId());
            }
            var operation=file==null?new Applied(mutate(c,b),null):apply(c,b,file);
            var ack=operation.receipt();
            monitoring.record(c.id(),new Monitoring.Recorded(monitoring.batch(false).generation(),
                    fields,ack.success(),ack.message(),ack.scanId()),operation.stats());
            return ack;
        });
    }

    private record Applied(Receipt receipt,Monitoring.ImportStats stats) {}

    private Applied apply(Command c,Batch b,com.japhy.demo.monitoring.Catalog.Package file) {
        if(b.revision()!=c.revision() || monitoring.busy())throw new IllegalStateException();
        var change=prepare(b,file);
        var p=change.preview();
        if(c.fail()){
            monitoring.failedImport("IMPORT_FAILED");
            return new Applied(new Receipt(false,"导入失败，未写入数据，请重试",""),null);
        }
        Long published=null;
        if(p.added()>0){
            var at=b.at();
            if(!change.added().expected_tasks().isEmpty() && !monitoring.hasTasks(null)){
                var times=Imports.packageOf(change.combined(),"").moments();
                at=times.get(times.size()-2);
            }
            long revision=Math.incrementExact(b.revision());
            monitoring.publish(change,at,revision);
            results.seed(change.added(),change.combined().collection_records(),revision);
            inspections.seed(change.added().metric_snapshots(),revision);
            published=revision;
        }
        var receipt=new Receipt(true,"新增 "+p.added()+" 条，跳过 "+p.skipped().size()+" 条，保留已有记录","");
        return new Applied(receipt,new Monitoring.ImportStats(published,p.added(),p.skipped().size()));
    }

    private Receipt mutate(Command c,Batch b) {
        if(c.action().equals("check"))
            return new Receipt(true,"演示计划核对通过，共 "+monitoring.plan().size()+" 项任务","");
        if(b.revision()!=c.revision()) throw new IllegalStateException("状态已变更");
        if(c.action().equals("time")) {
            var pack=monitoring.settings();
            var time=LocalDateTime.parse(c.at());
            if(!moments(b,pack).contains(time))throw new IllegalArgumentException();
            monitoring.changeClock(time);
            return new Receipt(true,"已切换模拟时点","");
        }
        var range=scope(monitoring.settings(),c.asset(),c.platform(),c.from(),c.to());
        if(c.action().equals("inspect")){
            var reports=inspections.reconcile(range,b.at());
            var report=Review.scan(range,b.at(),details(range,b),reports);
            if(report.total()==0 && report.checked()==0)
                return new Receipt(true,"当前范围暂无可巡检数据","");
            inspections.record(c.id(),b,range,report,c.fail());
            return new Receipt(!c.fail(),c.fail()?"巡检失败，请重试":"巡检完成",c.fail()?"":c.id().toString());
        }
        var item=detail(c.task());
        if(item.row().action().isBlank()||!item.row().action().equals(c.action())||
            !range.dates(item.row().platform(),LocalDate.parse(item.row().day())) ||
            !(range.asset().isEmpty() || range.asset().equals(item.row().asset()) || range.asset().equals(item.row().brand())))
            throw new IllegalStateException();
        if(c.action().equals("parse")) {
            item.captures().stream().filter(x->x.payload_valid()&&x.capture_id().equals(c.capture()))
                    .findFirst().orElseThrow();
        } else {
            if(!c.capture().isEmpty()) throw new IllegalArgumentException();
            monitoring.fixture(c.task());
        }
        String id=c.id().toString();
        monitoring.begin(id,c.task(),c.action(),item.row().effective()?"有效完成":item.row().problem(),
                c.capture(),c.analysisMode());
        playback.enqueue(id,c.fail(),c.analysisMode());
        return new Receipt(true,"任务已提交","");
    }
}
