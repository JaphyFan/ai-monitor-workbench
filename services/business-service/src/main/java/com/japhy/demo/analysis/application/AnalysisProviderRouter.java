package com.japhy.demo.analysis.application;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.analysis.Playback;
import com.japhy.demo.analysis.application.GrantSource.Grant;
import com.japhy.demo.analysis.application.WorkPort.Binding;
import com.japhy.demo.analysis.domain.Evidence;
import com.japhy.demo.monitoring.Monitoring;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class AnalysisProviderRouter implements Playback {
    private final WorkPort jobs;
    private final Monitoring monitoring;
    private final AnalysisDraftProvider mock;
    private final LiveProvider live;
    private final GrantSource grants;
    private final boolean enabled;

    public AnalysisProviderRouter(WorkPort jobs, Monitoring monitoring, GrantSource grants,
                                  @Qualifier("workbenchMock") AnalysisDraftProvider mock,
                                  ObjectProvider<LiveProvider> models,
                                  @Value("${monitor.ai.live-enabled:false}") String enabled) {
        this.jobs = jobs;
        this.monitoring = monitoring;
        this.mock = mock;
        this.enabled = "true".equalsIgnoreCase(enabled);
        this.live = this.enabled ? models.getIfAvailable() : null;
        this.grants = grants;
    }

    private Optional<Grant> current() {
        if (live == null) return Optional.empty();
        return grants.current().filter(g -> g.permit().valid(Instant.now(),live))
                .filter(g -> g.permit().workspaceId().equals(monitoring.workspaceId())
                        && g.permit().generation() == monitoring.batch(false).generation());
    }

    public Status status() {
        if (!enabled) return new Status("disabled",null);
        if (live == null) return new Status("unconfigured",null);
        var grant = current();
        if (grant.isEmpty()) return new Status("unconfigured",live.model());
        return new Status(jobs.used(grant.get().permit().authorizationId()) ? "exhausted" : "configured",live.model());
    }

    public List<LiveOption> options(List<Capture> captures) {
        var grant = current().orElse(null);
        String unavailable = !enabled ? "Live 未启用" : grant == null ? "模型配置或授权不可用"
                : jobs.used(grant.permit().authorizationId()) ? "本次授权已使用" : "";
        return captures.stream().map(c -> {
            String reason = unavailable;
            if (reason.isEmpty() && binding(grant,c,input(c)) == null) reason = "该回答未获授权或缺少有效正文";
            return new LiveOption(c.capture_id(),reason.isEmpty(),reason);
        }).toList();
    }

    public List<Invocation> invocations(List<Attempt> attempts) {
        return jobs.invocations(attempts.stream().filter(a -> !"seed".equals(a.action())).map(Attempt::attempt_id).toList());
    }

    AnalysisInput input(Capture c) {
        return new AnalysisInput(monitoring.assetName(c.asset_id()),c.question(),c.raw_answer(),c.source_url());
    }

    private Binding binding(Grant grant, Capture capture, AnalysisInput input) {
        var permit = grant.permit();
        if (!permit.capture().equals(capture.capture_id()) || !permit.task().equals(capture.task_key())
                || !capture.payload_valid() || capture.raw_answer()==null || Evidence.body(capture).isBlank()) return null;
        var history = monitoring.history(permit.task());
        var task = history.tasks().stream().filter(t -> permit.task().equals(t.task_key())).findFirst().orElse(null);
        if (task == null || !history.captures().contains(capture) || !monitoring.trusted(task,capture,input.targetName())
                || !input.equals(input(capture)) || !permit.inputDigest().equals(live.inputDigest(input))) return null;
        return new Binding(permit.authorizationId(),grant.digest(),permit.inputDigest(),permit.configDigest(),live.responseFormat());
    }

    public void enqueue(String id, boolean fail, String mode) {
        Binding approved = null;
        if ("live".equals(mode)) {
            var grant = current().orElseThrow(NotAllowed::new);
            var permit = grant.permit();
            var data = monitoring.history(permit.task());
            var attempt = data.attempts().stream().filter(a -> a.attempt_id().equals(id)).findFirst().orElseThrow(NotAllowed::new);
            if (fail || !"parse".equals(attempt.action()) || jobs.used(permit.authorizationId())) throw new NotAllowed();
            var capture = data.captures().stream().filter(c -> c.capture_id().equals(attempt.capture_id()))
                    .findFirst().orElseThrow(NotAllowed::new);
            approved = binding(grant,capture,input(capture));
            if (approved == null) throw new NotAllowed();
        } else if (!"mock".equals(mode)) throw new IllegalArgumentException();
        jobs.enqueue(id,fail,mode,approved,monitoring.batch(false).at());
    }

    LiveProvider authorized(Binding expected, Capture capture, AnalysisInput input) {
        if (expected == null) throw new NotAllowed();
        var grant = current().orElseThrow(NotAllowed::new);
        if (!expected.equals(binding(grant,capture,input))) throw new NotAllowed();
        return live;
    }

    // Database checks can take time. Re-read the exact approved bytes after the last lease query.
    AnalysisOutcome invoke(Binding expected, AnalysisInput input) {
        var grant = grants.current().orElseThrow(NotAllowed::new);
        if (!grant.digest().equals(expected.grantDigest()) || !grant.permit().valid(Instant.now(),live))
            throw new NotAllowed();
        return live.analyze(input);
    }

    AnalysisOutcome local(AnalysisInput input) { return mock.analyze(input); }
}
