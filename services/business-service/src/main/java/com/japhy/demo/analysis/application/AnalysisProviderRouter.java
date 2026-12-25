package com.japhy.demo.analysis.application;

import com.japhy.demo.analysis.Playback;
import com.japhy.demo.analysis.application.WorkPort.Binding;
import com.japhy.demo.monitoring.Catalog.Attempt;
import com.japhy.demo.monitoring.Catalog.Capture;
import com.japhy.demo.monitoring.Monitoring;
import java.net.URI;
import java.util.List;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;

@Service
public class AnalysisProviderRouter implements Playback {
    private final WorkPort jobs;
    private final Monitoring monitoring;
    private final AnalysisDraftProvider mock;
    private final LiveConfiguration config;

    public AnalysisProviderRouter(WorkPort jobs, Monitoring monitoring,
                                  @Qualifier("workbenchMock") AnalysisDraftProvider mock,
                                  LiveConfiguration config) {
        this.jobs = jobs;
        this.monitoring = monitoring;
        this.mock = mock;
        this.config = config;
    }

    public Status status() {
        if (config.issue()!=null) return new Status("unconfigured",null,config.issue());
        return config.provider()==null ? new Status("disabled",null,null)
                : new Status("configured",config.provider().model(),null);
    }

    private String restriction(Capture capture) {
        if (config.issue()!=null) return config.issue();
        if (config.provider()==null) return "Live 未启用";
        if (capture==null || !capture.payload_valid() || capture.raw_answer()==null || capture.raw_answer().isBlank())
            return "该回答缺少有效正文";
        try {
            var source = URI.create(capture.source_url());
            if (source.getHost()==null || !("https".equals(source.getScheme()) || "http".equals(source.getScheme())))
                return "来源地址无效";
            if (source.getRawUserInfo()!=null) return "来源地址含身份信息，不能发送";
        } catch (IllegalArgumentException invalid) {
            return "来源地址无效";
        }
        return "";
    }

    public List<LiveOption> options(List<Capture> captures) {
        return captures.stream().map(c -> {
            String reason = restriction(c);
            return new LiveOption(c.capture_id(),reason.isEmpty(),reason);
        }).toList();
    }

    public List<Invocation> invocations(List<Attempt> attempts) {
        return jobs.invocations(attempts.stream().filter(a -> !"seed".equals(a.action())).map(Attempt::attempt_id).toList());
    }

    AnalysisInput input(Capture c) {
        return new AnalysisInput(monitoring.assetName(c.asset_id()),c.question(),c.raw_answer(),c.source_url());
    }

    private Binding binding(Capture capture, AnalysisInput input) {
        if (!restriction(capture).isEmpty()) throw new NotAllowed();
        var provider = config.provider();
        return new Binding(provider.inputDigest(input),provider.configDigest(),provider.responseFormat());
    }

    public void enqueue(String id, String mode, Capture capture) {
        Binding binding = null;
        if ("live".equals(mode)) {
            if (capture==null) throw new NotAllowed();
            binding = binding(capture,input(capture));
        } else if (!"mock".equals(mode)) throw new IllegalArgumentException();
        jobs.enqueue(id,mode,binding,monitoring.batch(false).at());
    }

    // A queued operation must not silently switch input or destination after a restart.
    LiveProvider resolve(Binding expected, Capture capture, AnalysisInput input) {
        if (expected==null || !expected.equals(binding(capture,input))) throw new NotAllowed();
        return config.provider();
    }

    AnalysisOutcome local(AnalysisInput input) { return mock.analyze(input); }
}
