package com.japhy.demo.analysis.infrastructure;

import com.japhy.demo.analysis.application.AnalysisDraftProvider;
import com.japhy.demo.analysis.application.AnalysisInput;
import com.japhy.demo.analysis.application.AnalysisOutcome;
import com.japhy.demo.analysis.domain.AnalysisDraft;
import com.japhy.demo.analysis.domain.Evidence;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component("workbenchMock")
final class MockAnalysisProvider implements AnalysisDraftProvider {
    private static final Pattern LINE = Pattern.compile("[^\\r\\n]+");
    private static final Pattern SENTENCE = Pattern.compile("[^。！？!?\\r\\n]+[。！？!?]?");
    private static final Pattern WARNING = Pattern.compile(
            "(?:需|须|请|建议|应|待|先)(?:要|进行)?人工核验|不兼容|无法兼容|(?:安全|兼容性?|漏电|起火|过热|短路|烫伤|爆炸)(?:问题|风险|隐患)"
            + "|(?:可能|容易|会|可导致|有|存在).{0,16}(?:漏电|起火|过热|短路|烫伤|爆炸)(?!保护|防护|预警|检测|报警)");
    private static final Pattern DENIED = Pattern.compile(
            "无需|无须|不用|不必|不需|不存在|未发现|没有|并无|已排除|不会|不涉及|未见|已消除|无(?:任何)?(?:安全|兼容性?|漏电|起火|过热|短路|烫伤|爆炸)(?:风险|隐患|问题)");
    private static final Pattern DECISION = Pattern.compile(
            "(?:无法确认|不确定|未确认|尚不明确|未知).{1,64}(?<!无)(?:须|需|应|请|先).{0,8}(?:确认|核实|核验)"
            + ".{0,20}(?:再|才).{0,8}(?:决定|选择|购买|采购|使用|选用)");
    private static final Pattern GENERIC = Pattern.compile("^(?:注意[：:]\\s*)?(?:该类型|此类|这类|通用建议|同类产品)");
    private static final Pattern DIRECT = Pattern.compile(
            "^(?:有|存在|可能|需|须|与.{1,16}(?:不兼容|无法兼容)|不兼容|无法兼容|容易|会|的电源|的接口)");
    private static final Pattern OTHER = Pattern.compile("^(?:另一款|其他品牌|其他型号|竞品)");
    private static final Pattern REFERENCE = Pattern.compile("^(?:前者|后者|两者|它|该产品|该设备|需人工核验)");
    private static final Pattern CLAUSE = Pattern.compile("[，,；;]|但是?|然而|不过");

    // Keep complete original sentences. In particular, never attribute a warning to the
    // monitored asset just because it was recommended in another clause.
    private static boolean warns(String sentence) {
        if (sentence.endsWith("？") || sentence.endsWith("?")) return false;
        if (DECISION.matcher(sentence).find()) return true;
        for (String clause : CLAUSE.split(sentence)) {
            if (WARNING.matcher(clause).find() && !DENIED.matcher(clause).find()) return true;
        }
        return false;
    }

    private static String attribution(String sentence, String name) {
        if (GENERIC.matcher(sentence).find()) return "通用场景";
        if (OTHER.matcher(sentence).find()) return "其他对象";
        // Only label a direct subject. Preserve the original wording for comparisons.
        String first = CLAUSE.split(sentence, 2)[0];
        if (first.startsWith(name) && !first.contains("相比") && !first.contains("对比")
                && DIRECT.matcher(first.substring(name.length()).strip()).find()
                && warns(first)) return "监测对象";
        return "回答提示";
    }

    public AnalysisOutcome analyze(AnalysisInput input) {
        var name = input.targetName();
        var raw = input.rawAnswer();
        var lines = LINE.matcher(raw);
        var body = new StringBuilder();
        var notices = new StringBuilder();
        int start = -1, end = -1;
        while (lines.find()) {
            String text = lines.group().strip();
            if (!Evidence.isMockBodyLine(text, input.question())) continue;
            body.append(text).append('\n');
            var sentences = SENTENCE.matcher(raw).region(lines.start(), lines.end());
            int context = lines.start();
            while (sentences.find()) {
                String sentence = sentences.group().strip();
                if (warns(sentence)) {
                    int from = REFERENCE.matcher(sentence).find() ? context : sentences.start();
                    if (start < 0) start = from;
                    end = sentences.end();
                    notices.append(attribution(sentence, name))
                            .append("「").append(raw.substring(from, end).strip()).append("」");
                }
                context = sentences.start();
            }
        }
        if (body.isEmpty()) return new AnalysisOutcome(null, "证据不符", "offline-mock", null, null);
        boolean mention = body.indexOf(name) >= 0;
        boolean recommend = Arrays.stream(body.toString().split("[。，；！？\n]"))
                .anyMatch(s -> s.contains(name) && s.matches(".*(优先考虑|建议选用|推荐选择|建议优先|优先选择|明确推荐).*")
                        && !s.matches(".*(不建议|不推荐|不优先|未明确).*"));
        String evidence = start >= 0 ? raw.substring(start, end).strip()
                : mention ? name : body.toString().lines().reduce((a,b) -> b).orElse("");
        String summary = mention ? "回答提及" + name + (recommend ? "，明确推荐。" : "，未明确推荐。") : "回答未提及目标。";
        var citations = Evidence.mockCitations(raw, input.question(), input.sourceUrl());
        var draft = new AnalysisDraft(summary + notices, mention, recommend, evidence, citations,
                notices.isEmpty() ? List.of() : List.of(Evidence.RISK_FLAG));
        return new AnalysisOutcome(draft, "", "offline-mock", null, null);
    }
}
