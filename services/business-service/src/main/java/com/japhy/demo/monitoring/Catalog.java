package com.japhy.demo.monitoring;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/** Typed offline interchange. Full records never form the list response. */
public final class Catalog {
    private Catalog() {}
    public record Source(String connector_id, String platform, String collection_mode, String endpoint,
                         int rate_limit_per_minute, boolean enabled) {}
    public record Asset(String asset_id, String asset_name, String brand_id, String brand_name,
                        String official_domain, String tenant_id, boolean active) {}
    public record Intent(String intent_id, String asset_id, String question, String intent_type, String scenario) {}
    public record Task(String task_key, String asset_id, String brand_id, String tenant_id, String intent_id,
                       String platform, LocalDate business_date, String question, LocalDateTime analysis_due_at) {}
    public static final String SCHEDULED = "待自动分析";
    public record Attempt(String attempt_id, String attempt_code, String task_key, long attempt_no, String state, LocalDateTime queued_at,
                          LocalDateTime finished_at, String error_code, String action, String before_state,
                          String after_state, String capture_id, Long result_version) {
        public boolean scheduled() { return "parse".equals(action) && SCHEDULED.equals(before_state); }
    }
    public record Capture(String capture_id, String task_key, String asset_id, String platform,
                          LocalDate business_date, String intent_id, String question, String raw_answer,
                          String source_url, LocalDateTime captured_at, Integer http_status, boolean payload_valid) {}
    public record Result(String result_id, String task_key, String capture_id, String model_mode,
                         Boolean brand_mentioned, Boolean recommended, List<String> citation_urls,
                         String evidence_text, String summary, List<String> risk_flags,
                         LocalDateTime analyzed_at, long result_version) {}
    public record Fixture(String task_key, String raw_answer, String source_url) {}
    public record Report(String brand_id, String platform, LocalDate business_date, int expected_tasks,
                         int reported_completed, Double reported_mention_rate, LocalDateTime generated_at) {}
    /** Optional provenance belongs to the import, not to the public task/configuration DTOs. */
    public record Input(List<Source> connectors, List<Asset> assets, List<Intent> intents, List<Task> expected_tasks,
                        List<Attempt> task_attempts, List<Capture> collection_records, List<Result> analysis_results,
                        List<Fixture> recovery_fixtures, List<Report> metric_snapshots,
                        @com.fasterxml.jackson.annotation.JsonIgnore
                        Map<String, Map<String, Map<String, Object>>> metadata) {
        public Input(List<Source> connectors, List<Asset> assets, List<Intent> intents, List<Task> expected_tasks,
                     List<Attempt> task_attempts, List<Capture> collection_records, List<Result> analysis_results,
                     List<Fixture> recovery_fixtures, List<Report> metric_snapshots) {
            this(connectors, assets, intents, expected_tasks, task_attempts, collection_records,
                    analysis_results, recovery_fixtures, metric_snapshots, Map.of());
        }
        public Map<String, Object> meta(String section, String id) {
            return metadata.getOrDefault(section, Map.of()).getOrDefault(id, Map.of());
        }
        public boolean empty() {
            return connectors.isEmpty() && assets.isEmpty() && intents.isEmpty() && expected_tasks.isEmpty()
                    && task_attempts.isEmpty() && collection_records.isEmpty() && analysis_results.isEmpty()
                    && recovery_fixtures.isEmpty() && metric_snapshots.isEmpty();
        }
    }
    public record Settings(List<LocalDate> dates, List<LocalDateTime> moments, List<Source> sources,
                           List<Asset> assets, List<Intent> intents, int planned, int attempts, int captures,
                           int analyses, int reports, int fixtures) {}
    public record Package(Input input, List<LocalDate> dates, String digest) {}
    public record Batch(long revision, int generation, LocalDateTime at) {}
    public record Data(List<Task> tasks, List<Attempt> attempts, List<Capture> captures, java.util.Set<String> fixtureKeys) {}
    public static final String BATCH = "offline-v1";
}
