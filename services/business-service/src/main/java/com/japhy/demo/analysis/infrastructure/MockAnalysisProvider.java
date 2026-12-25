package com.japhy.demo.analysis.infrastructure;

import com.japhy.demo.analysis.application.AnalysisDraftProvider;
import com.japhy.demo.analysis.application.AnalysisInput;
import com.japhy.demo.analysis.application.AnalysisOutcome;
import com.japhy.demo.analysis.domain.AnalysisDraft;
import java.util.Arrays;
import java.util.List;
import org.springframework.stereotype.Component;

@Component("workbenchMock")
final class MockAnalysisProvider implements AnalysisDraftProvider {
    public AnalysisOutcome analyze(AnalysisInput input) {
        var name = input.targetName();
        var body = input.rawAnswer().lines().filter(l -> !l.startsWith("模拟平台：") && !l.startsWith("问题："))
                .reduce("", String::concat);
        boolean mention = body.contains(name);
        boolean recommend = Arrays.stream(body.split("[。，；！？]"))
                .anyMatch(s -> s.contains(name) && s.matches(".*(优先考虑|建议选用|推荐选择|建议优先|优先选择|明确推荐).*")
                        && !s.matches(".*(不建议|不推荐|不优先|未明确).*"));
        String evidence = mention ? name : input.rawAnswer().lines().filter(l -> !l.isBlank()).reduce((a,b) -> b).orElse("");
        String summary = mention ? "回答提及" + name + (recommend ? "，明确推荐。" : "，未明确推荐。") : "回答未提及目标。";
        var draft = new AnalysisDraft(summary, mention, recommend, evidence, List.of(input.sourceUrl()),
                body.contains("人工核验") ? List.of("needs_verification") : List.of());
        return new AnalysisOutcome(draft, "", "offline-mock", null, null);
    }
}
