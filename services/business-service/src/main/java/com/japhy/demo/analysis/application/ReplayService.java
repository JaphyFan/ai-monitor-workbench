package com.japhy.demo.analysis.application;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.analysis.Playback;
import com.japhy.demo.analysis.application.WorkPort.Call;
import com.japhy.demo.analysis.application.WorkPort.Lease;
import com.japhy.demo.analysis.domain.Evidence;
import com.japhy.demo.monitoring.Monitoring;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class ReplayService {
    private static final long LAST_VERSION = 9_007_199_254_740_991L;
    private final Monitoring monitoring;
    private final WorkPort jobs;
    private final TransactionTemplate transactions;
    private final AnalysisProviderRouter providers;
    private final AtomicBoolean occupied = new AtomicBoolean();

    public ReplayService(Monitoring monitoring, WorkPort jobs, TransactionTemplate transactions,
                         AnalysisProviderRouter providers) {
        this.monitoring = monitoring;
        this.jobs = jobs;
        this.transactions = transactions;
        this.providers = providers;
    }

    private record Step(Lease lease, Call call, Attempt attempt, Task task, Capture capture, Batch batch) {}

    public void poll() {
        if (!occupied.compareAndSet(false,true)) return;
        try {
            jobs.claim().ifPresent(this::advance);
        } finally {
            occupied.set(false);
        }
    }

    private Step load(Lease lease) {
        var batch = monitoring.batch(true);
        String id = lease.operation();
        var history = monitoring.history(monitoring.taskForAttempt(id));
        var attempt = history.attempts().stream().filter(a -> id.equals(a.attempt_id())).findFirst().orElseThrow();
        var task = history.tasks().stream().filter(t -> t.task_key().equals(attempt.task_key())).findFirst().orElseThrow();
        var capture = history.captures().stream().filter(c -> c.capture_id().equals(attempt.capture_id())
                && c.task_key().equals(task.task_key())).findFirst().orElse(null);
        return new Step(lease,jobs.call(id),attempt,task,capture,batch);
    }

    // A lease covers a single phase. No database transaction spans the remote call.
    private void advance(Lease lease) {
        Step send = transactions.execute(tx -> {
            Step step = load(lease);
            String phase = step.attempt().state();
            if ("sending".equals(step.call().state())) {
                fail(step,"OUTCOME_UNKNOWN");
            } else if (!step.batch().at().equals(step.call().observedAt())) {
                fail(step,"WORKSPACE_CHANGED");
            } else if (lease.attempt()>8 || (lease.fail() && !"queued".equals(phase))) {
                fail(step,"collecting".equals(phase) ? "COLLECTION_TIMEOUT" : "MODEL_TIMEOUT");
            } else switch (phase) {
                case "queued" -> next(step,"parse".equals(step.attempt().action()) ? "parsing" : "collecting");
                case "collecting" -> {
                    monitoring.collect(lease.operation(),step.task());
                    next(step,"parsing");
                }
                case "parsing" -> {
                    if (step.capture()==null) fail(step,"原文关联错误");
                    else if (jobs.nextVersion(step.task().task_key())>LAST_VERSION) fail(step,"VERSION_LIMIT");
                    else if (lease.live()) {
                        try {
                            var live = providers.authorized(step.call().binding(),step.capture(),providers.input(step.capture()));
                            jobs.reserve(lease,live.requestTimeout());
                            return step;
                        } catch (Playback.NotAllowed denied) {
                            fail(step,"LIVE_NOT_ALLOWED");
                        }
                    } else {
                        saveOutcome(step,providers.local(providers.input(step.capture())),0);
                    }
                }
                case "validating" -> validate(step);
                default -> throw new IllegalStateException("非法执行阶段");
            }
            return null;
        });
        if (send != null) invoke(send);
    }

    private void invoke(Step send) {
        var input = providers.input(send.capture());
        long start = System.nanoTime();
        AnalysisOutcome result;
        try {
            var live = providers.authorized(send.call().binding(),send.capture(),input);
            if (!jobs.maySend(send.lease(),live.requestTimeout())) {
                result = unknown();
            } else {
                start = System.nanoTime();
                result = providers.invoke(send.call().binding(),input);
                if (System.nanoTime() - start >= live.requestTimeout().toNanos()) result = unknown();
            }
        } catch (Playback.NotAllowed revoked) {
            result = new AnalysisOutcome(null,"LIVE_NOT_ALLOWED",null,null,null);
        } catch (RuntimeException uncertain) {
            result = unknown();
        }
        var outcome = result;
        long elapsed = TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-start);
        transactions.executeWithoutResult(tx -> {
            var current = load(send.lease());
            if (current.batch().generation()!=send.batch().generation()
                    || !current.batch().at().equals(send.batch().at()) || !send.capture().equals(current.capture())
                    || !current.attempt().equals(send.attempt()) || !current.call().binding().equals(send.call().binding()))
                throw new IllegalStateException("执行已失效");
            saveOutcome(current,outcome,elapsed);
        });
    }

    private static AnalysisOutcome unknown() {
        return new AnalysisOutcome(null,"OUTCOME_UNKNOWN",null,null,null);
    }

    private void saveOutcome(Step step, AnalysisOutcome outcome, long elapsed) {
        jobs.recordOutcome(step.lease(),outcome,elapsed);
        if (outcome.draft()==null) fail(step,outcome.error());
        else next(step,"validating");
    }

    private void validate(Step step) {
        var draft = step.call().draft();
        if (draft==null || step.capture()==null) {
            fail(step,"MISSING_DRAFT");
            return;
        }
        long version = jobs.nextVersion(step.task().task_key());
        if (version>LAST_VERSION) {
            fail(step,"VERSION_LIMIT");
            return;
        }
        var lease = step.lease();
        var result = new Result("RESULT-"+lease.operation(),step.task().task_key(),step.capture().capture_id(),
                lease.mode(),draft.brandMentioned(),draft.recommended(),draft.citationUrls(),draft.evidenceText(),
                draft.summary(),draft.riskFlags(),step.batch().at(),version);
        String error = Evidence.check(step.capture(),result);
        jobs.save(result,step.batch().generation(),error,step.call().model());
        boolean valid = error.isEmpty();
        monitoring.finish(lease.operation(),error,valid?"有效完成":step.attempt().before_state(),version);
        jobs.release(lease,valid?"done":"failed",valid?draft.evidenceText():null);
    }

    private void next(Step step, String phase) {
        monitoring.phase(step.lease().operation(),phase);
        jobs.release(step.lease(),"queued",null);
    }

    private void fail(Step step, String error) {
        monitoring.finish(step.lease().operation(),error,step.attempt().before_state(),null);
        jobs.release(step.lease(),"failed",null);
    }
}
