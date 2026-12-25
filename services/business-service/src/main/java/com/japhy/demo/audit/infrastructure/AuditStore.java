package com.japhy.demo.audit.infrastructure;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.audit.*;
import com.japhy.demo.audit.Reports.*;
import java.time.OffsetDateTime;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
class AuditStore implements Inspections, Reports {
    private final JdbcClient db;
    private final JsonMapper json;
    AuditStore(JdbcClient db,JsonMapper json){this.db=db;this.json=json;}

    public void seed(List<Report> reports,long revision) {
        for (var r:reports) db.sql("""
                insert into metric_snapshot(batch,brand_id,platform,business_date,generated_at,
                    expected_tasks,reported_completed,reported_mention_rate,import_revision)
                values(?,?,?,?,?,?,?,?,?)
                """).params(BATCH,r.brand_id(),r.platform(),r.business_date(),r.generated_at(),
                        r.expected_tasks(),r.reported_completed(),r.reported_mention_rate(),revision).update();
    }

    private static Report report(ResultSet rs) throws SQLException {
        var rate=rs.getBigDecimal("reported_mention_rate");
        return new Report(rs.getString("brand_id"),rs.getString("platform"),rs.getObject("business_date",LocalDate.class),
                rs.getInt("expected_tasks"),rs.getInt("reported_completed"),rate==null?null:rate.doubleValue(),
                rs.getObject("generated_at",LocalDateTime.class));
    }

    public List<Report> reports() {
        return db.sql("""
                select brand_id,platform,business_date,generated_at,expected_tasks,reported_completed,reported_mention_rate
                from metric_snapshot where batch=? order by business_date,brand_id,platform,generated_at
                """).param(BATCH).query((rs,n)->report(rs)).list();
    }

    public boolean hasReports(LocalDateTime through) {
        return db.sql("""
                select exists(select 1 from metric_snapshot where batch=? and generated_at<=?)
                """).params(BATCH,through).query(Boolean.class).single();
    }

    // Each report sees only the imported plan and valid versions available when it was added.
    // Keep the report even when no task matches. One effective version contributes at most once.
    private static final String SNAPSHOT_ROWS = """
                from metric_snapshot m
                left join expected_task t
                  on t.batch=m.batch and t.platform=m.platform and t.business_date=m.business_date
                     and t.brand_id=m.brand_id and t.import_revision<=m.import_revision
                left join lateral (
                    select r.id,r.analyzed_at,r.result_version,r.problem,r.brand_mentioned,
                           row_number() over (order by (r.problem='') desc,r.analyzed_at desc,r.result_version desc) as rank
                    from analysis_result r
                    where r.task_key=t.task_key and r.generation=0 and r.model_mode='seed_mock'
                      and r.import_revision<=m.import_revision and r.analyzed_at<=m.generated_at
                ) v on true
                """;

    public List<Review.Reconciliation> reconcile(Review.Scope scope,LocalDateTime at) {
        return db.sql("""
                select m.brand_id,m.platform,m.business_date,m.generated_at,m.expected_tasks,
                       m.reported_completed,m.reported_mention_rate,
                       count(t.task_key) as planned,count(*) filter(where v.problem='') as completed,
                       count(*) filter(where v.problem='' and v.brand_mentioned) as mentions
                """ + SNAPSHOT_ROWS + """
                where m.batch=:batch and m.generated_at<=:at and m.business_date between :start and :end
                  and (v.rank is null or v.rank=1)
                  and (:asset='' or m.brand_id=:asset) and (:platform='' or m.platform=:platform)
                group by m.brand_id,m.platform,m.business_date,m.generated_at
                order by m.business_date,m.brand_id,m.platform,m.generated_at
                """).param("batch",BATCH).param("at",at).param("start",scope.from()).param("end",scope.to())
                .param("asset",scope.asset()).param("platform",scope.platform())
                .query((rs,n)->new Review.Reconciliation(report(rs),rs.getInt("planned"),
                        rs.getInt("completed"),rs.getInt("mentions"))).list();
    }

    public Comparison compare(Key key) {
        record Line(Report report, Entry entry) {}
        var lines = db.sql("""
                select m.*,t.task_key,t.question,v.*
                """ + SNAPSHOT_ROWS + """
                where m.batch=? and m.brand_id=? and m.platform=? and m.business_date=? and m.generated_at=?
                order by t.task_key,v.rank
                """).params(BATCH,key.brand(),key.platform(),key.date(),key.generated()).query((rs,n)->{
            var task = rs.getString("task_key");
            if (task==null) return new Line(report(rs),null);
            var time = rs.getObject("analyzed_at",LocalDateTime.class);
            String exclusion = time==null ? "快照生成时无解析结果" : rs.getString("problem");
            if (exclusion.isEmpty() && rs.getLong("rank")>1) exclusion="已有更新的有效版本";
            return new Line(report(rs),new Entry(task,rs.getString("question"),rs.getString("id"),
                    rs.getObject("result_version",Long.class),time==null?null:time.toString(),
                    rs.getObject("brand_mentioned",Boolean.class),exclusion));
        }).list();
        if (lines.isEmpty()) throw new NoSuchElementException();
        var entries = lines.stream().map(Line::entry).filter(Objects::nonNull).toList();
        var valid = entries.stream().filter(e->e.exclusion().isEmpty()).toList();
        var counts = new Review.Reconciliation(lines.getFirst().report(),
                (int)entries.stream().map(Entry::task).distinct().count(),valid.size(),
                (int)valid.stream().filter(Entry::mentioned).count());
        return new Comparison(counts.difference().orElseThrow(IllegalStateException::new),entries);
    }

    public List<Key> corrected(LocalDateTime through,int rule) {
        return db.sql("""
                select brand_id,platform,business_date,generated_at from report_correction
                where generated_at<=? and rule_version=? order by id
                """).params(through,rule).query((rs,n)->new Key(rs.getString("brand_id"),rs.getString("platform"),
                        rs.getObject("business_date",LocalDate.class).toString(),
                        rs.getObject("generated_at",LocalDateTime.class).toString())).list();
    }

    public List<History> history(Key key) {
        return db.sql("""
                select id,corrected_at,rule_version,reason,comparison,preview from report_correction
                where brand_id=? and platform=? and business_date=? and generated_at=? order by id desc
                """).params(key.brand(),key.platform(),key.date(),key.generated()).query((rs,n)->
                new History(new Edition(rs.getString("id"),rs.getObject("corrected_at",OffsetDateTime.class)
                        .toInstant().toString(),rs.getInt("rule_version"),rs.getString("reason"),
                        json.readValue(rs.getString("comparison"),Review.Difference.class)),rs.getString("preview"))).list();
    }

    public void append(Comparison comparison,int rule,String preview,String reason) {
        var d=comparison.difference();
        db.sql("""
                insert into report_correction(brand_id,platform,business_date,generated_at,rule_version,
                       preview,reason,comparison,evidence) values(?,?,?,?,?,?,?,?::jsonb,?::jsonb)
                """).params(d.brand(),d.platform(),LocalDate.parse(d.day()),LocalDateTime.parse(d.at()),rule,
                        preview,reason,json.writeValueAsString(d),json.writeValueAsString(comparison.entries())).update();
    }

    public void record(UUID id,Batch batch,Review.Scope scope,Review.Scan scan) {
        db.sql("""
            insert into audit_run(id,batch,generation,scope_asset,scope_platform,scope_from,scope_to,
                                  observed_at,revision,rule_version,state,summary,issues)
            values(?,?,?,?,?,?,?,?,?,2,?,?::jsonb - 'issues',?::jsonb)
            """).params(id,BATCH,batch.generation(),scope.asset(),scope.platform(),scope.from(),scope.to(),
                batch.at(),batch.revision(),"completed",
                json.writeValueAsString(scan),json.writeValueAsString(scan.issues())).update();
    }

    private static final String FULL_SCOPE="""
                scope_asset='' and scope_platform=''
                        and not exists (select 1 from expected_task t where t.batch=a.batch
                            and t.import_revision<=a.revision and t.business_date not between a.scope_from and a.scope_to)
                        and not exists (select 1 from metric_snapshot m where m.batch=a.batch
                            and m.import_revision<=a.revision and m.business_date not between a.scope_from and a.scope_to)
                """;

    public List<Execution> executions(Batch batch,Optional<UUID> id) {
        return db.sql("""
                select a.id,a.created_at,a.summary->>'time',
                       exists(select 1 from import_batch b where b.id=a.id::text
                              and b.generation=a.generation and b.command_action='inspect'),
                       a.summary->>'total',a.summary->>'missing',jsonb_array_length(a.summary->'differences'),
                       case when :details then a.summary || jsonb_build_object('issues',a.issues) end
                from audit_run a
                where a.batch=:batch and a.generation=:generation and a.state='completed'
                  and jsonb_typeof(a.issues)='array' and a.scope_from is not null and a.scope_to is not null
                  and (:list or a.id=:id) and (%s)
                order by a.created_at desc,a.revision desc,a.id desc
                """.formatted(FULL_SCOPE)).param("batch",BATCH).param("generation",batch.generation())
                .param("list",id.isEmpty()).param("details",id.isPresent()).param("id",id.orElse(null))
                .query((rs,n)->new Execution(rs.getObject(1,UUID.class),
                        rs.getObject(2,OffsetDateTime.class).toInstant().toString(),rs.getString(3),
                        rs.getBoolean(4),rs.getInt(5),rs.getInt(6),rs.getInt(7),
                        id.isPresent()?json.readValue(rs.getString(8),Review.Scan.class):null)).list();
    }

    public Optional<Review.Scan> find(Optional<UUID> id,Batch batch,Review.Scope scope) {
        // Older manual scans may cover only part of the catalog. Only replay those by exact link.
        record Stored(Review.Scan scan,long revision,boolean exact) {}
        var stored=db.sql("""
                select summary || jsonb_build_object('issues',issues),revision,
                       scope_asset=:asset and scope_platform=:platform and scope_from=:start and scope_to=:end
                from audit_run a
                where batch=:batch and generation=:generation and observed_at=:at and state='completed'
                  and issues is not null and scope_from is not null and scope_to is not null
                  and (:latest or id=:id)
                  and ((id=:id and scope_asset=:asset and scope_platform=:platform
                        and scope_from=:start and scope_to=:end)
                    or (%s))
                order by created_at desc,revision desc,id desc limit 1
                """.formatted(FULL_SCOPE)).param("latest",id.isEmpty()).param("id",id.orElse(null))
                .param("batch",BATCH).param("generation",batch.generation()).param("at",batch.at())
                .param("asset",scope.asset()).param("platform",scope.platform()).param("start",scope.from())
                .param("end",scope.to())
                .query((rs,n)->new Stored(json.readValue(rs.getString(1),Review.Scan.class),
                        rs.getLong(2),rs.getBoolean(3))).optional();
        return stored.map(run->run.exact()?run.scan():project(run.scan(),run.revision(),batch,scope));
    }

    // Only immutable membership comes from the import tables. Never recalculate historical issues from live results.
    private Review.Scan project(Review.Scan scan,long revision,Batch batch,Review.Scope scope) {
        var params=Map.of("batch",BATCH,"revision",revision,"at",batch.at(),"asset",scope.asset(),
                "platform",scope.platform(),"start",scope.from(),"end",scope.to());
        var tasks=db.sql("""
                select task_key from expected_task
                where batch=:batch and import_revision<=:revision and business_date<=cast(:at as date)
                  and business_date between :start and :end and (:platform='' or platform=:platform)
                  and (:asset='' or asset_id=:asset or brand_id=:asset)
                """).params(params).query(String.class).list();
        int checked=db.sql("""
                select count(*) from metric_snapshot
                where batch=:batch and import_revision<=:revision and generated_at<=:at
                  and business_date between :start and :end and (:platform='' or platform=:platform)
                  and (:asset='' or brand_id=:asset)
                """).params(params).query(Integer.class).single();
        return Review.project(scan,scope,Set.copyOf(tasks),checked);
    }
}
