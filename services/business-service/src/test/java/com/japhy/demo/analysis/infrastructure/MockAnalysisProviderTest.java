package com.japhy.demo.analysis.infrastructure;

import static org.junit.jupiter.api.Assertions.*;

import com.japhy.demo.analysis.application.AnalysisInput;
import java.util.List;
import org.junit.jupiter.api.Test;

class MockAnalysisProviderTest {
    private final MockAnalysisProvider provider = new MockAnalysisProvider();
    private static final String SOURCE = "https://example.org/answer";

    @Test void metadataAndRepeatedQuestionAreNotEvidence() {
        var input = new AnalysisInput("Acme", "推荐选择 Acme 吗？",
                "模拟平台：Acme\n推荐选择 Acme 吗？\n请比较实际参数。\nSource: " + SOURCE, SOURCE);
        var draft = provider.analyze(input).draft();
        assertFalse(draft.brandMentioned());
        assertFalse(draft.recommended());
        assertEquals("请比较实际参数。", draft.evidenceText());
        assertTrue(draft.citationUrls().isEmpty());
    }

    @Test void requiresBodyAndKeepsExplicitReference() {
        var empty = provider.analyze(new AnalysisInput("Acme", "如何选？", "问题：如何选？\n来源：" + SOURCE, SOURCE));
        assertNull(empty.draft());
        assertEquals("证据不符", empty.error());
        var draft = provider.analyze(new AnalysisInput("Acme", "如何选？",
                "建议选用 Acme。需人工核验。", SOURCE)).draft();
        assertTrue(draft.brandMentioned());
        assertTrue(draft.recommended());
        assertEquals("建议选用 Acme。需人工核验。", draft.evidenceText());
        assertTrue(draft.citationUrls().isEmpty());
        assertEquals(List.of("needs_verification"), draft.riskFlags());
    }

    @Test void citesTheCaptureSourceOnlyWhenItAppearsAsACompleteLinkInTheAnswerBody() {
        String question = "如何使用 " + SOURCE + "？";
        for (var text : List.of(question + "\n请查看说明。", "来源：" + SOURCE + "\n请查看说明。",
                "参考 " + SOURCE + "/details", "参考 " + SOURCE + "?v=2", "参考 " + SOURCE + "#section",
                "参考 https://example.org/other")) {
            var draft = provider.analyze(new AnalysisInput("Acme", question, text, SOURCE)).draft();
            assertTrue(draft.citationUrls().isEmpty(), text);
        }
        for (var text : List.of("参考 [资料](" + SOURCE + ")。", "参见 " + SOURCE + "，另见 " + SOURCE)) {
            var draft = provider.analyze(new AnalysisInput("Acme", question, text, SOURCE)).draft();
            assertEquals(List.of(SOURCE), draft.citationUrls(), text);
        }
    }

    @Test void negativeOrSeparateClausesDoNotRecommendTheTarget() {
        for (var text : List.of("不建议选用 Acme。", "Acme 较贵，建议选用另一款。")) {
            var draft = provider.analyze(new AnalysisInput("Acme", "如何选？", text, "")).draft();
            assertTrue(draft.brandMentioned());
            assertFalse(draft.recommended());
            assertTrue(draft.citationUrls().isEmpty());
            assertTrue(draft.riskFlags().isEmpty());
        }
    }

    @Test void warningBelongsToTheAnswerEvenWithoutMentionOrWhenRecommendingAnotherBrand() {
        String general = "注意：该类型建议涉及兼容性或安全风险，需人工核验。";
        var input = new AnalysisInput("Acme", "怎么选？", "不同产品请比较。 " + general, "");
        var result = provider.analyze(input).draft();
        assertFalse(result.brandMentioned());
        assertEquals(List.of("needs_verification"), result.riskFlags());
        assertTrue(result.summary().contains("通用场景"));
        assertEquals(general, result.evidenceText());

        String other = "乙有漏电风险，建议选用 Acme。";
        var draft = provider.analyze(new AnalysisInput("Acme", "怎么选？", other, "")).draft();
        assertTrue(draft.recommended());
        assertEquals(List.of("needs_verification"), draft.riskFlags());
        assertTrue(draft.summary().contains("乙有漏电风险"));
        assertEquals(other, draft.evidenceText());
    }

    @Test void includesTheSubjectAndPreservesContextForPronouns() {
        var target = provider.analyze(new AnalysisInput("甲","如何选？","甲与旧设备不兼容。","")).draft();
        assertTrue(target.summary().contains("监测对象「甲与旧设备不兼容。"));
        var other = provider.analyze(new AnalysisInput("甲","如何选？","另一款灯具有漏电风险。建议选用甲。","")).draft();
        assertTrue(other.summary().contains("其他对象「另一款灯具有漏电风险。"));
        String text = "可比较甲与乙。后者有起火风险。";
        var comparison = provider.analyze(new AnalysisInput("甲","如何选？",text,"")).draft();
        assertEquals(text, comparison.evidenceText());
        assertTrue(comparison.summary().contains(text));
        String otherOnly = "甲与乙相比只有乙存在漏电风险。";
        var compared = provider.analyze(new AnalysisInput("甲","如何选？",otherOnly,"")).draft();
        assertFalse(compared.summary().contains("监测对象「"));
        assertTrue(compared.summary().contains(otherOnly));
    }

    @Test void requiresAnAffirmativeWarningInTheBody() {
        for (String text : List.of("无需人工核验。", "确认不存在兼容性风险。", "没有漏电风险。",
                "Acme 具有过热保护功能。", "Acme 有漏电保护装置。",
                "价格较高，不推荐购买。", "请根据需要核对规格。", "是否存在安全风险？", "无法确认是否适合家庭。")) {
            var draft = provider.analyze(new AnalysisInput("Acme", "需人工核验吗？",
                    "问题：是否存在安全风险？\n需人工核验吗？\n来源：人工核验\n" + text, "")).draft();
            assertTrue(draft.riskFlags().isEmpty(), text);
        }
        for (String text : List.of("Acme 不存在漏电风险，但可能与旧设备不兼容。", "使用时可能导致设备过热。",
                "无法确认实际工作温度，需核实后才能决定是否采购。")) {
            var draft = provider.analyze(new AnalysisInput("Acme", "怎么选？", text, "")).draft();
            assertEquals(List.of("needs_verification"), draft.riskFlags(), text);
            assertEquals(text, draft.evidenceText());
        }
    }

    @Test void severalWarningsProduceOneFlagAndOneContiguousQuote() {
        String body = "甲存在安全隐患。\r\n乙有兼容性风险。";
        var draft = provider.analyze(new AnalysisInput("甲", "如何选？",
                "问题：甲存在安全隐患。\r\n" + body + "请查看资料。", "")).draft();
        assertEquals(List.of("needs_verification"), draft.riskFlags());
        assertEquals(body, draft.evidenceText());
    }
}
