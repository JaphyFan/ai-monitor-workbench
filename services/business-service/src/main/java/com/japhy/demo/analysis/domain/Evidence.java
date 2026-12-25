package com.japhy.demo.analysis.domain;

import com.japhy.demo.monitoring.Catalog.Capture;
import com.japhy.demo.monitoring.Catalog.Result;
import java.net.URI;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

public final class Evidence {
    private Evidence() {}

    public static final String REVIEW = "待复核";
    public static final String REVIEW_FLAG = "review_required";
    public static final String RISK_FLAG = "needs_verification";
    private static final Set<String> FLAGS = Set.of(RISK_FLAG, REVIEW_FLAG);
    private static final Pattern MOCK_HEADER = Pattern.compile(
            "^(?:模拟平台|平台|问题|提问|来源|采集时间|回答时间|日期|系统指令|操作指令|system|question|source|url)\\s*[:：]",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern LINK = Pattern.compile(
            "(?i)(?<![a-z0-9_:/])https?://[^\\s<>\\\"【】（）。，；！？、]+");

    // Structural checks only. The model owns interpretation of the complete answer.
    public static String check(Capture capture, Result result) {
        if (capture == null || !capture.payload_valid() || !capture.task_key().equals(result.task_key())
                || !capture.capture_id().equals(result.capture_id()) || blank(capture.raw_answer()))
            return "原文关联错误";
        if (blank(result.summary()) || result.brand_mentioned() == null || result.recommended() == null
                || result.risk_flags() == null || result.citation_urls() == null
                || result.risk_flags().stream().anyMatch(Evidence::blank)
                || result.citation_urls().stream().anyMatch(Evidence::blank)) return "结构错误";
        if (blank(result.evidence_text()) || !capture.raw_answer().contains(result.evidence_text()))
            return "证据不符";
        if ("mock".equals(result.model_mode())) {
            var urls = result.citation_urls();
            if (!urls.isEmpty() && !urls.equals(mockCitations(capture.raw_answer(), capture.question(), capture.source_url())))
                return "引用不匹配";
        } else {
            if (!verifiedLinks(capture, result)) return "引用不匹配";
            if (result.recommended() && !result.brand_mentioned()) return "推荐与提及不符";
        }
        var flags = new HashSet<>(result.risk_flags());
        if (flags.size() != result.risk_flags().size() || !FLAGS.containsAll(flags)) return "风险标记错误";
        return flags.contains(REVIEW_FLAG) ? REVIEW : "";
    }

    private static boolean blank(String value) { return value == null || value.isBlank(); }

    public static boolean isMockBodyLine(String text, String question) {
        return !text.isEmpty() && !MOCK_HEADER.matcher(text).find() && !text.equals(question.strip());
    }

    public static List<String> mockCitations(String raw, String question, String source) {
        if (blank(source)) return List.of();
        boolean cited = raw.lines().map(String::strip)
                .filter(line -> isMockBodyLine(line, question))
                .anyMatch(line -> linksIn(line).contains(source));
        return cited ? List.of(source) : List.of();
    }

    private static Set<String> linksIn(CharSequence text) {
        var sources = new HashSet<String>();
        var match = LINK.matcher(text);
        while (match.find()) {
            String link = match.group();
            sources.add(link);
            sources.add(link.replaceFirst("[)\\].,;!?]+$", ""));
        }
        return sources;
    }

    private static boolean verifiedLinks(Capture capture, Result result) {
        if (result.citation_urls().isEmpty()) return true;
        var sources = linksIn(capture.raw_answer());
        sources.add(capture.source_url());
        var seen = new HashSet<String>();
        for (String url : result.citation_urls()) {
            if (!sources.contains(url) || !seen.add(url)) return false;
            try {
                URI uri = URI.create(url);
                if (uri.getHost() == null || uri.getRawUserInfo() != null
                        || !("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme())))
                    return false;
            } catch (IllegalArgumentException malformed) {
                return false;
            }
        }
        return true;
    }
}
