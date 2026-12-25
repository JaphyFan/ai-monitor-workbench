package com.japhy.demo.analysis.infrastructure;

import java.util.Optional;
import java.util.UUID;
import com.japhy.demo.analysis.application.QueuePort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class JobStore implements QueuePort {
    private final JdbcClient db;

    public JobStore(JdbcClient db) {
        this.db = db;
    }

    public long pending() {
        return db.sql("select count(*) from analysis_job where state in ('queued','running')")
                .query(Long.class).single();
    }

    public Optional<Claim> claim() {
        return db.sql("""
            update analysis_job set state='running', attempt=attempt+1,
                available_at=now()+interval '30 seconds'
            where id=(select id from analysis_job
                      where operation is null and state in ('queued','running') and available_at<=now()
                      order by available_at,id limit 1 for update skip locked)
            returning id,attempt,sample
            """).query(Claim.class).optional();
    }

    public boolean complete(Claim job, String evidence) {
        return db.sql("""
            update analysis_job set state='done', draft=?, finished_at=clock_timestamp(),error_code=''
            where id=? and operation is null and attempt=? and state='running' and available_at>clock_timestamp()
            """).params(evidence, job.id(), job.attempt()).update() == 1;
    }

    public boolean retry(Claim job) {
        return db.sql("""
            update analysis_job set state=case when attempt>=3 then 'failed' else 'queued' end,
                available_at=now()+interval '2 seconds'*attempt,
                finished_at=case when attempt>=3 then clock_timestamp() end, error_code='PROVIDER_ERROR'
            where id=? and operation is null and attempt=? and state='running' and available_at>clock_timestamp()
            """).params(job.id(), job.attempt()).update() == 1;
    }

    public boolean reject(Claim job) {
        return db.sql("""
            update analysis_job set state='failed',finished_at=clock_timestamp(),error_code='INVALID_EVIDENCE'
            where id=? and operation is null and attempt=? and state='running' and available_at>clock_timestamp()
            """).params(job.id(), job.attempt()).update() == 1;
    }

    public boolean cancel(UUID id) {
        return db.sql("""
            update analysis_job set state='cancelled',finished_at=clock_timestamp(),error_code='CANCELLED'
            where id=? and operation is null and state in ('queued','running')
            """).param(id).update() == 1;
    }
}
