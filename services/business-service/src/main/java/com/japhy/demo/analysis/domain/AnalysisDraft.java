package com.japhy.demo.analysis.domain;

import java.util.List;

public record AnalysisDraft(String summary, boolean brandMentioned, boolean recommended,
                            String evidenceText, List<String> citationUrls, List<String> riskFlags) {
    public AnalysisDraft {
        citationUrls = List.copyOf(citationUrls);
        riskFlags = List.copyOf(riskFlags);
    }

    @Override public String toString() { return "AnalysisDraft[redacted]"; }
}
