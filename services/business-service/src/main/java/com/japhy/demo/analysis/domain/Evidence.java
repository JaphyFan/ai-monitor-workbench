package com.japhy.demo.analysis.domain;

import static com.japhy.demo.monitoring.Catalog.*;
import java.util.stream.Collectors;

public final class Evidence {
    private Evidence() {}

    public static String check(Capture c, Result r) {
        if (r.summary()==null || r.summary().isBlank() || r.brand_mentioned()==null || r.recommended()==null
                || r.risk_flags()==null || r.citation_urls()==null
                || r.risk_flags().stream().anyMatch(s->s==null || s.isBlank())
                || r.citation_urls().stream().anyMatch(s->s==null || s.isBlank())) return "结构错误";
        if (c==null || !c.payload_valid() || !c.task_key().equals(r.task_key())
                || !c.capture_id().equals(r.capture_id()) || c.raw_answer()==null || c.raw_answer().isBlank())
            return "原文关联错误";
        if (r.evidence_text()==null || r.evidence_text().isBlank() || !c.raw_answer().contains(r.evidence_text()))
            return "证据不符";
        if ("live".equals(r.model_mode())) {
            if (r.recommended() && !r.brand_mentioned()) return "推荐与提及不符";
            if (r.risk_flags().size()>1 || r.risk_flags().stream().anyMatch(f->!"needs_verification".equals(f)))
                return "风险标记错误";
            String body = body(c);
            if (body.isBlank() || !body.contains(r.evidence_text())) return "证据不符";
            if (r.citation_urls().size()>1 || r.citation_urls().stream().anyMatch(u->!body.contains(u)))
                return "引用不匹配";
        }
        return r.citation_urls().stream().allMatch(u->u.equals(c.source_url())) ? "" : "引用不匹配";
    }

    public static String body(Capture capture) {
        return capture.raw_answer().lines()
                .filter(line -> !line.strip().matches("^(模拟平台|平台|问题|提问|来源|采集时间|回答时间|日期|URL)[:：].*"))
                .filter(line -> !line.strip().equals(capture.question().strip()))
                .collect(Collectors.joining("\n"));
    }
}
