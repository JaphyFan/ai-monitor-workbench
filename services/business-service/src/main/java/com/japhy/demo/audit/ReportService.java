package com.japhy.demo.audit;

import com.japhy.demo.audit.Reports.*;
import com.japhy.demo.audit.domain.Correction;
import com.japhy.demo.monitoring.Monitoring;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@Service
public class ReportService {
    public record Request(Key key, String action, String preview) {}
    public record Detail(Review.Difference difference, List<Entry> entries, int rule,
                         String preview, List<Edition> history) {}

    private final Monitoring monitoring;
    private final Reports reports;
    private final JsonMapper json;

    ReportService(Monitoring monitoring, Reports reports, JsonMapper json) {
        this.monitoring = monitoring;
        this.reports = reports;
        this.json = json;
    }

    @Transactional(readOnly=true)
    public List<Key> corrected() {
        return reports.corrected(monitoring.batch(false).at(), Correction.RULE);
    }

    @Transactional
    public Detail review(Request request) {
        var key = request.key();
        Correction.validate(request.action(), request.preview());
        if (key.brand().isBlank() || key.platform().isBlank() || key.brand().contains("\0")
                || key.platform().contains("\0") || !key.date().toString().equals(key.day())
                || !key.generated().toString().equals(key.at())) throw new IllegalArgumentException();
        boolean confirm = "confirm".equals(request.action());
        // Serialize confirmations with other workspace changes before checking the preview.
        var batch = monitoring.batch(confirm);
        if (key.generated().isAfter(batch.at())) throw new NoSuchElementException();
        var comparison = reports.compare(key);
        var history = reports.history(key);
        String token = digest(List.of(Correction.RULE, batch, comparison));
        if (confirm && Correction.shouldAppend(history, request.preview(), token)) {
            reports.append(comparison, Correction.RULE, token, Correction.BASIS);
            history = reports.history(key);
        }
        boolean saved = history.stream().anyMatch(h -> h.edition().rule() == Correction.RULE);
        boolean preview = !saved && "recalculate".equals(request.action());
        return new Detail(comparison.difference(), comparison.entries(), Correction.RULE,
                preview ? token : "", history.stream().map(History::edition).toList());
    }

    private String digest(Object value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(value)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
