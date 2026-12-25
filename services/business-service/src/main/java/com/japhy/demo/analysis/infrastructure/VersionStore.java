package com.japhy.demo.analysis.infrastructure;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.analysis.Results;
import com.japhy.demo.analysis.application.WorkPort;
import com.japhy.demo.analysis.Playback.Invocation;
import com.japhy.demo.analysis.application.AnalysisOutcome;
import com.japhy.demo.analysis.domain.AnalysisDraft;
import java.time.Duration;
import com.japhy.demo.analysis.domain.Evidence;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
class VersionStore implements Results, WorkPort {
    private final JdbcClient db;
    private final JsonMapper json;
    VersionStore(JdbcClient db,JsonMapper json){this.db=db;this.json=json;}

    public void seed(Input input,List<Capture> captures,long revision) {
        Map<String,Capture> caps = new HashMap<>();
        captures.forEach(c->caps.put(c.capture_id(),c));
        for (var result : input.analysis_results()) {
            var fields = input.meta("analysis_results",result.result_id());
            insert(result,0,Evidence.check(caps.get(result.capture_id()),result),revision,
                    (String)fields.get("model_name"),(String)fields.get("sentiment"));
        }
    }

    public void save(Result result,int generation,String problem,String model) {
        insert(result,generation,problem,0,model,null);
    }

    private void insert(Result r,int generation,String problem,long revision,String modelName,String sentiment) {
        db.sql("""
            insert into analysis_result(id,task_key,generation,capture_id,result_version,analyzed_at,problem,
                model_mode,brand_mentioned,recommended,citation_urls,evidence_text,summary,risk_flags,
                import_revision,model_name,sentiment,rule_version,capture_generation)
            values(?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?::jsonb,?,?,?, ?, (select generation from collection_record where id=?))
            """).params(r.result_id(),r.task_key(),generation,r.capture_id(),r.result_version(),
                    r.analyzed_at(),problem,r.model_mode(),r.brand_mentioned(),r.recommended(),
                    json.writeValueAsString(r.citation_urls()),r.evidence_text(),r.summary(),
                    json.writeValueAsString(r.risk_flags()),revision,modelName,sentiment,"live".equals(r.model_mode())?2:1,r.capture_id()).update();
    }

    private static final String COLUMNS = """
            select id,task_key,capture_id,model_mode,brand_mentioned,recommended,citation_urls,risk_flags,
                   analyzed_at,result_version,problem
            """;
    private static final String CURRENT =
            " generation in (0,(select generation from import_batch where id=:batch)) ";
    private static final String ORDER = " order by task_key,analyzed_at,result_version";

    private Result result(ResultSet row,boolean detail) throws SQLException {
        return new Result(row.getString("id"),row.getString("task_key"),row.getString("capture_id"),
                row.getString("model_mode"),row.getBoolean("brand_mentioned"),row.getBoolean("recommended"),
                List.of(json.readValue(row.getString("citation_urls"),String[].class)),
                detail?row.getString("evidence_text"):"",detail?row.getString("summary"):"",
                List.of(json.readValue(row.getString("risk_flags"),String[].class)),
                row.getObject("analyzed_at",LocalDateTime.class),row.getLong("result_version"));
    }

    public List<Result> imported() {
        return db.sql(COLUMNS+",evidence_text,summary from analysis_result where generation=0"+ORDER)
                .query((rs,n)->result(rs,true)).list();
    }

    public List<Result> recovered() {
        return db.sql(COLUMNS+"""
                ,evidence_text,summary from analysis_result
                where generation=(select generation from import_batch where id=?)
                """).param(BATCH).query((rs,n)->result(rs,true)).list();
    }

    public List<Checked> versions(String task) {
        return db.sql(COLUMNS+",evidence_text,summary from analysis_result where task_key=:task and "+CURRENT+ORDER)
                .param("task",task).param("batch",BATCH)
                .query((rs,n)->new Checked(result(rs,true),rs.getString("problem"))).list();
    }

    public List<Checked> summaries(List<Task> tasks) {
        if (tasks.isEmpty()) return List.of();
        return db.sql(COLUMNS+" from analysis_result where task_key=any(:keys) and "+CURRENT+ORDER)
                .param("keys",tasks.stream().map(Task::task_key).toArray(String[]::new),java.sql.Types.ARRAY)
                .param("batch",BATCH).query((rs,n)->new Checked(result(rs,false),rs.getString("problem"))).list();
    }

    public void enqueue(String id, boolean fail, String mode, Binding grant, LocalDateTime at) {
        db.sql("""
            insert into analysis_job(request_key,operation,simulate_failure,analysis_mode)
            values(?,?,?,?)
            """).params("demo-"+id,id,fail,mode).update();
        db.sql("""
            insert into analysis_invocation(operation_id,model_mode,observed_at,authorization_id,
                grant_digest,input_digest,target_config_id,prompt_version,response_format)
            values(?,?,?,?,?,?,?,?,?)
            """).params(id,mode,at,grant==null?null:grant.authorization(),grant==null?null:grant.grantDigest(),
                    grant==null?null:grant.inputDigest(),grant==null?null:grant.configDigest(),
                    grant==null?null:"answer-analysis/v2",grant==null?null:grant.responseFormat()).update();
    }

    public boolean used(UUID authorization) {
        return db.sql("select exists(select from analysis_invocation where authorization_id=? and sent_at is not null)")
                .param(authorization).query(Boolean.class).single();
    }

    public List<Invocation> invocations(List<String> attempts) {
        if (attempts.isEmpty()) return List.of();
        return db.sql("""
            select operation_id as attempt_id,model_mode as mode,model_name as model,duration_ms
            from analysis_invocation where operation_id = any(:ids) order by created_at
            """).param("ids",attempts.toArray(String[]::new),java.sql.Types.ARRAY)
                .query(Invocation.class).list();
    }

    public Call call(String operation) {
        return db.sql("select * from analysis_invocation where operation_id=?").param(operation).query((row,n) -> {
            var auth = row.getObject("authorization_id",UUID.class);
            var binding = auth == null ? null : new Binding(auth,row.getString("grant_digest"),
                    row.getString("input_digest"),row.getString("target_config_id"),row.getString("response_format"));
            var draft = row.getString("draft");
            return new Call(row.getString("invocation_status"),binding,row.getObject("observed_at",LocalDateTime.class),
                    draft==null ? null : json.readValue(draft,AnalysisDraft.class),row.getString("model_name"));
        }).single();
    }

    private static final String ACTIVE = """
            operation=? and attempt=? and state='running' and analysis_mode='live'
            and available_at>clock_timestamp()
            """;

    public void reserve(Lease lease, Duration timeout) {
        requireOne(db.sql("""
            update analysis_job set available_at=clock_timestamp() + ? * interval '1 millisecond'
            where """ + " " + ACTIVE).params(timeout.plusSeconds(30).toMillis(),lease.operation(),lease.attempt()).update());
        requireOne(db.sql("""
            update analysis_invocation set invocation_status='sending',sent_at=clock_timestamp()
            where operation_id=? and model_mode='live' and invocation_status='pending' and sent_at is null
            """).param(lease.operation()).update());
    }

    public boolean maySend(Lease lease, Duration timeout) {
        return db.sql("select exists(select from analysis_job where " + ACTIVE + """
                and available_at > clock_timestamp() + ? * interval '1 millisecond'
                and exists(select from analysis_invocation where operation_id=operation and invocation_status='sending'))
                """).params(lease.operation(),lease.attempt(),timeout.toMillis()).query(Boolean.class).single();
    }

    public void recordOutcome(Lease lease, AnalysisOutcome outcome, long elapsed) {
        var draft = outcome.draft();
        requireOne(db.sql("""
            update analysis_invocation set draft=?::jsonb,invocation_status=case when ? then 'draft' else invocation_status end,
                model_name=?,duration_ms=?,input_tokens=?,output_tokens=?
            where operation_id=? and invocation_status=? and model_mode=?
            """).params(draft==null ? null : json.writeValueAsString(draft),draft!=null,outcome.model(),elapsed,
                outcome.inputTokens(),outcome.outputTokens(),lease.operation(),lease.live()?"sending":"pending",lease.mode())
                .update());
    }

    private static void requireOne(int count) {
        if (count!=1) throw new IllegalStateException("执行已失效");
    }

    public Optional<Lease> claim() {
        return db.sql("""
            update analysis_job set state='running',attempt=attempt+1,available_at=clock_timestamp()+interval '30 seconds'
            where id=(select id from analysis_job where operation is not null and state in ('running','queued')
                and available_at<=clock_timestamp() order by available_at,id limit 1 for update skip locked)
            returning operation,attempt,simulate_failure as fail,analysis_mode as mode
            """).query(Lease.class).optional();
    }

    public long nextVersion(String task) {
        return db.sql("""
            select coalesce(max(result_version),0)+1 from analysis_result
            where task_key=:task and
            """+CURRENT).param("task",task).param("batch",BATCH).query(Long.class).single();
    }

    public void release(Lease lease,String state,String draft) {
        int count=db.sql("""
            update analysis_job j set state=:state,draft=:draft,available_at=clock_timestamp()+interval '400 milliseconds',
                finished_at=case when :state in ('failed','done') then clock_timestamp() end,
                error_code=case when :state='failed' then a.error_code else '' end
            from task_attempt a where a.id=j.operation and j.operation=:id and j.attempt=:attempt
                and j.state='running' and j.available_at>clock_timestamp()
            """).param("state",state).param("draft",draft).param("id",lease.operation())
                .param("attempt",lease.attempt()).update();
        requireOne(count);
        if (!"queued".equals(state)) {
            requireOne(db.sql("""
                update analysis_invocation i set invocation_status=?,draft=null,
                    finished_at=clock_timestamp(),error_code=a.error_code
                from task_attempt a where i.operation_id=? and a.id=i.operation_id and i.finished_at is null
                """).params(state,lease.operation()).update());
        }
    }
}
