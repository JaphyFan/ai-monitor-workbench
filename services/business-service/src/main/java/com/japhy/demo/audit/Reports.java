package com.japhy.demo.audit;

import java.time.*;
import java.util.List;

public interface Reports {
    record Key(String brand, String platform, String day, String at) {
        public LocalDate date() { return LocalDate.parse(day); }
        public LocalDateTime generated() { return LocalDateTime.parse(at); }
    }
    record Entry(String task, String question, String result, Long version, String analyzedAt,
                 Boolean mentioned, String exclusion) {}
    record Comparison(Review.Difference difference, List<Entry> entries) {}
    record Edition(String id, String correctedAt, int rule, String reason, Review.Difference difference) {}
    record History(Edition edition, String preview) {}

    List<Key> corrected(LocalDateTime through, int rule);
    Comparison compare(Key key);
    List<History> history(Key key);
    void append(Comparison comparison, int rule, String preview, String reason);
}
