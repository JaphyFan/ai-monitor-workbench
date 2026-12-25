package com.japhy.demo.audit.infrastructure;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.audit.*;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
class AuditStore implements Inspections {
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

    public List<LocalDateTime> inspectionMoments(Batch batch) {
        return db.sql("""
                select distinct observed_at from audit_run
                where batch=? and generation=? and state='completed'
                """).params(BATCH,batch.generation()).query(LocalDateTime.class).list();
    }

    public boolean hasReports(LocalDateTime through) {
        return db.sql("""
                select exists(select 1 from metric_snapshot where batch=? and (?::timestamp is null or generated_at<=?))
                """).params(BATCH,through,through).query(Boolean.class).single();
    }

    // Each report sees only the imported plan and valid versions available when it was added.
    // Keep the report even when no task matches. One effective version contributes at most once.
    public List<Review.Reconciliation> reconcile(Review.Scope scope,LocalDateTime at) {
        return db.sql("""
                select m.brand_id,m.platform,m.business_date,m.generated_at,m.expected_tasks,
                       m.reported_completed,m.reported_mention_rate,
                       count(t.task_key) as planned,count(v.brand_mentioned) as completed,
                       count(*) filter(where v.brand_mentioned) as mentions
                from metric_snapshot m
                left join expected_task t
                  on t.batch=m.batch and t.platform=m.platform and t.business_date=m.business_date
                     and t.brand_id=m.brand_id and t.import_revision<=m.import_revision
                left join lateral (
                    select r.brand_mentioned from analysis_result r
                    where r.task_key=t.task_key and r.generation=0 and r.model_mode='seed_mock'
                      and r.import_revision<=m.import_revision and r.analyzed_at<=m.generated_at and r.problem=''
                    order by r.analyzed_at desc,r.result_version desc limit 1
                ) v on true
                where m.batch=:batch and m.generated_at<=:at and m.business_date between :start and :end
                  and (:asset='' or m.brand_id=:asset) and (:platform='' or m.platform=:platform)
                group by m.brand_id,m.platform,m.business_date,m.generated_at
                order by m.business_date,m.brand_id,m.platform,m.generated_at
                """).param("batch",BATCH).param("at",at).param("start",scope.from()).param("end",scope.to())
                .param("asset",scope.asset()).param("platform",scope.platform())
                .query((rs,n)->new Review.Reconciliation(report(rs),rs.getInt("planned"),
                        rs.getInt("completed"),rs.getInt("mentions"))).list();
    }

    public void record(UUID id,Batch batch,Review.Scope scope,Review.Scan scan,boolean failed) {
        db.sql("""
            insert into audit_run(id,batch,generation,scope_asset,scope_platform,scope_from,scope_to,
                                  observed_at,revision,state,summary,issues)
            values(?,?,?,?,?,?,?,?,?,?,?::jsonb - 'issues',?::jsonb)
            """).params(id,BATCH,batch.generation(),scope.asset(),scope.platform(),scope.from(),scope.to(),
                batch.at(),batch.revision(),failed?"failed":"completed",
                json.writeValueAsString(scan),json.writeValueAsString(scan.issues())).update();
    }

    public Optional<Review.Scan> find(UUID id,Batch batch,Review.Scope scope) {
        // A legacy summary is preserved verbatim. NULL explicitly means the original issue list was never captured.
        return db.sql("""
                select summary || jsonb_build_object('issues',issues) from audit_run a
                where id=:id and batch=:batch and generation=:generation and observed_at=:at and state='completed'
                  and ((scope_asset=:asset and scope_platform=:platform and scope_from=:start and scope_to=:end)
                       or (issues is null and legacy_scope=:legacy and coalesce((
                           select b.command_action='inspect' and b.generation=a.generation
                               and b.receipt #>> '{request,5}'=:asset and b.receipt #>> '{request,6}'=:platform
                           from import_batch b where b.id=a.id::text
                       ), :unambiguous)))
                """).param("id",id).param("batch",BATCH).param("generation",batch.generation()).param("at",batch.at())
                .param("asset",scope.asset()).param("platform",scope.platform()).param("start",scope.from())
                .param("end",scope.to()).param("legacy",scope.label())
                .param("unambiguous",!scope.asset().contains(", platform=") && !scope.platform().contains(", platform="))
                .query((rs,n)->json.readValue(rs.getString(1),Review.Scan.class)).optional();
    }
}
