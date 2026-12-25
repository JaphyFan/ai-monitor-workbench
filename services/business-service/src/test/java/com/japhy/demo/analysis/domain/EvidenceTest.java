package com.japhy.demo.analysis.domain;

import com.japhy.demo.monitoring.Catalog.Capture;
import com.japhy.demo.monitoring.Catalog.Result;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class EvidenceTest {
    private static final String SOURCE = "https://example.test/Acme";
    private static final String QUESTION = "如何使用 " + SOURCE + "？";

    private static Capture capture(String answer) {
        return new Capture("CAP-0001-01","task","asset","platform",null,"intent",QUESTION,
                answer,SOURCE,null,200,true);
    }

    private static Result result(String mode,String evidence,boolean mentioned,boolean recommended,String... urls) {
        return new Result("result","task","CAP-0001-01",mode,mentioned,recommended,List.of(urls),
                evidence,"摘要",List.of(),null,2);
    }

    @Test void mockChecksStructureEvidenceAndOnlyTheCaptureSource() {
        var c = capture("回答 https://other.test/page 参考 [资料](" + SOURCE + ")。");
        assertEquals("原文关联错误",Evidence.check(null,result("mock","回答",false,false)));
        assertEquals("结构错误",Evidence.check(c,result("mock","回答",false,false," ")));
        assertEquals("证据不符",Evidence.check(c,result("mock","虚构",false,false)));
        assertEquals("",Evidence.check(c,result("mock","回答",false,false)));
        assertEquals("",Evidence.check(c,result("mock","回答",true,true,SOURCE)));
        assertEquals("引用不匹配",Evidence.check(c,result("mock","回答",false,false,SOURCE,SOURCE)));
        assertEquals("引用不匹配",Evidence.check(c,result("mock","回答",false,false,"https://other.test/page")));
    }

    @Test void mockRejectsUncitedSourcesQuestionsMetadataAndLongerLinks() {
        var cited = result("mock","回答",false,false,SOURCE);
        for (var text : List.of("回答", "回答\r\n  " + QUESTION, "来源：" + SOURCE + "\n回答",
                "回答\n Source: " + SOURCE, "回答 " + SOURCE + "/details", "回答 " + SOURCE + "?v=2",
                "回答 " + SOURCE + "#section")) {
            assertEquals("引用不匹配",Evidence.check(capture(text),cited),text);
            assertEquals("",Evidence.check(capture(text),result("mock","回答",false,false)),text);
        }
        for (var mode : List.of("seed_mock","live"))
            assertEquals("",Evidence.check(capture("回答"),result(mode,"回答",false,false,SOURCE)));
    }

    @Test void importedFilesCannotBypassEvidence() {
        assertEquals("证据不符",Evidence.check(capture("回答"),result("seed_mock","虚构",false,false)));
    }

    @Test void modelOwnsLanguageAndNoLineIsDiscarded() {
        for (String answer : List.of("问题：这款是我的首选。","模拟平台：品牌","Je le prendrais.")) {
            assertEquals("",Evidence.check(capture(answer),result("live",answer,true,true)));
            assertEquals("",Evidence.check(capture(answer),result("live",answer,false,false)));
        }
    }

    @Test void validatesTraceabilityAndBooleanConsistency() {
        var c = capture("原文");
        assertEquals("证据不符",Evidence.check(c,result("live","其他",true,false)));
        assertEquals("证据不符",Evidence.check(c,result("live"," ",true,false)));
        assertEquals("推荐与提及不符",Evidence.check(c,result("live","原文",false,true)));
        assertEquals("原文关联错误",Evidence.check(null,result("live","原文",false,false)));
    }

    @Test void acceptsDistinctTraceableLinksOnly() {
        var link = "https://other.test/path?q=2";
        var c = capture("参考 [资料]("+link+")。https://user@private.test");
        assertEquals("",Evidence.check(c,result("live","参考",true,false,SOURCE,link)));
        assertEquals("",Evidence.check(c,result("live","参考",true,false)));
        for (var invalid : List.of("https://other.test/path",link+"3","https://user@private.test","bad"))
            assertEquals("引用不匹配",Evidence.check(c,result("live","参考",true,false,invalid)));
        assertEquals("引用不匹配",Evidence.check(c,result("live","参考",true,false,link,link)));
    }

    private String checkFlags(String quote, String... flags) {
        return Evidence.check(capture("原文"),new Result("result","task","CAP-0001-01","live",true,false,
                List.of(),quote,"摘要",List.of(flags),null,2));
    }

    @Test void reviewDoesNotMaskInvalidEvidenceOrConflateProductRisk() {
        assertEquals("",checkFlags("原文","needs_verification"));
        assertEquals("待复核",checkFlags("原文","review_required","needs_verification"));
        assertEquals("证据不符",checkFlags("虚构","review_required"));
        assertEquals("风险标记错误",checkFlags("原文","review_required","review_required"));
        assertEquals("风险标记错误",checkFlags("原文","unknown"));
    }
    @Test void mockValidatesFlagsAfterCheckingItsOwnSource() {
        for (var flags : List.of(List.of("unknown"), List.of("needs_verification","needs_verification"),
                List.of("review_required"))) {
            var value = new Result("result","task","CAP-0001-01","mock",false,false,
                    List.of(SOURCE),"原文","摘要",flags,null,2);
            assertEquals(flags.contains("review_required") ? "待复核" : "风险标记错误",
                    Evidence.check(capture("原文 " + SOURCE),value));
        }
    }
}
