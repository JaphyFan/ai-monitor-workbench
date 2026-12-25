package com.japhy.demo.monitoring.domain;

import static com.japhy.demo.monitoring.Catalog.*;

import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Stream;

/** Both files have already been validated separately. Only added rows may be inserted. */
public record Merge(Input combined, Input added, List<Skip> skipped) {
    public record Skip(String section, String key, String reason) {}
    private record Group(String brand, String platform, LocalDate day) {}
    private static final String DEPENDENCY = "关联记录冲突";
    private static final String DUPLICATE = "已有相同记录";
    private static final String CONFLICT = "记录标识相同，内容不同";

    public static Merge apply(Input old, Input incoming, Data history, List<Result> versions) {
        if (old == null || old.empty()) return new Merge(incoming, incoming, List.of());
        var skipped = new ArrayList<Skip>();
        var sources = new Table<>(skipped, "connectors", old, incoming, Input::connectors, Source::platform);
        var assets = new Table<>(skipped, "assets", old, incoming, Input::assets, Asset::asset_id);
        var intents = new Table<>(skipped, "intents", old, incoming, Input::intents, Intent::intent_id);
        var tasks = new Table<>(skipped, "expected_tasks", old, incoming, Input::expected_tasks, Task::task_key);
        var attempts = new Table<>(skipped, "task_attempts", old, incoming, Input::task_attempts, Attempt::attempt_id);
        var captures = new Table<>(skipped, "collection_records", old, incoming, Input::collection_records, Capture::capture_id);
        var results = new Table<>(skipped, "analysis_results", old, incoming, Input::analysis_results, Result::result_id);
        var fixtures = new Table<>(skipped, "recovery_fixtures", old, incoming, Input::recovery_fixtures, Fixture::task_key);
        var reports = new Table<>(skipped, "metric_snapshots", old, incoming, Input::metric_snapshots, r ->
                String.join("|", r.brand_id(), r.platform(), r.business_date().toString(), r.generated_at().toString()));

        sources.reserve(old.connectors(), Source::connector_id, "连接器编号已占用");
        intents.reserve(old.intents(), Intent::asset_id, "该对象已配置其他提问");
        incoming.connectors().forEach(c -> sources.offer(c, true));
        // Brand declarations need not precede their products in the file.
        incoming.assets().stream().filter(a -> a.asset_id().equals(a.brand_id()))
                .forEach(a -> assets.offer(a, true));
        incoming.assets().stream().filter(a -> !a.asset_id().equals(a.brand_id()))
                .forEach(a -> assets.offer(a, assets.accepted(a.brand_id())));
        incoming.intents().forEach(i -> intents.offer(i, assets.accepted(i.asset_id())));

        var usedAssets = new HashSet<String>();
        var usedPlatforms = new HashSet<String>();
        var usedIntents = new HashSet<String>();
        var blocked = new HashSet<Group>();
        for (var t : incoming.expected_tasks()) {
            tasks.offer(t, sources.accepted(t.platform()) && assets.accepted(t.asset_id())
                    && assets.accepted(t.brand_id()) && intents.accepted(t.intent_id()));
            if (tasks.accepted(t.task_key())) {
                usedAssets.add(t.asset_id());
                usedAssets.add(t.brand_id());
                usedPlatforms.add(t.platform());
                usedIntents.add(t.intent_id());
            } else {
                blocked.add(new Group(t.brand_id(), t.platform(), t.business_date()));
            }
        }
        // A rejected task must not leave a new, unusable filter or question behind.
        sources.retain(c -> !c.enabled() || usedPlatforms.contains(c.platform()));
        assets.retain(a -> !a.active() || usedAssets.contains(a.asset_id()));
        // A disabled product has no task of its own. Its parent must survive the task filter.
        assets.retain(a -> assets.accepted(a.brand_id()));
        intents.retain(i -> assets.accepted(i.asset_id()) && usedIntents.contains(i.intent_id()));

        // Recovery rows reserve their keys but must never become part of the immutable seed.
        var allAttempts = concat(old.task_attempts(), history.attempts());
        var allVersions = concat(old.analysis_results(), versions);
        attempts.reserve(history.attempts(), Attempt::attempt_id, "执行尝试编号已占用");
        attempts.reserve(allAttempts, a -> List.of(a.task_key(), a.attempt_no()), "任务尝试序号已占用");
        captures.reserve(history.captures(), Capture::capture_id, "采集回答编号已占用");
        results.reserve(versions, Result::result_id, "分析编号已占用");
        results.reserve(allVersions, r -> List.of(r.task_key(), r.result_version()), "任务分析版本已占用");
        incoming.task_attempts().forEach(a -> attempts.offer(a, tasks.accepted(a.task_key())));
        incoming.collection_records().forEach(c -> captures.offer(c, tasks.accepted(c.task_key())));
        incoming.analysis_results().forEach(r -> results.offer(r, captures.accepted(r.capture_id())));
        incoming.recovery_fixtures().forEach(f -> fixtures.offer(f, tasks.accepted(f.task_key())));
        incoming.metric_snapshots().forEach(r -> reports.offer(r,
                sources.accepted(r.platform()) && assets.accepted(r.brand_id())
                        && !blocked.contains(new Group(r.brand_id(), r.platform(), r.business_date()))));

        var addedMeta = new HashMap<String, Map<String, Map<String, Object>>>();
        var combinedMeta = new HashMap<>(old.metadata());
        for (var table : List.of(sources, assets, intents, tasks, attempts, captures, results, fixtures)) {
            var entries = table.addedMetadata();
            if (entries.isEmpty()) continue;
            addedMeta.put(table.section, entries);
            var combined = new HashMap<>(combinedMeta.getOrDefault(table.section, Map.of()));
            combined.putAll(entries);
            combinedMeta.put(table.section, Map.copyOf(combined));
        }
        var added = new Input(sources.added(), assets.added(), intents.added(), tasks.added(),
                attempts.added(), captures.added(), results.added(), fixtures.added(), reports.added(), Map.copyOf(addedMeta));
        var combined = new Input(sources.combined(), assets.combined(), intents.combined(), tasks.combined(),
                attempts.combined(), captures.combined(), results.combined(), fixtures.combined(), reports.combined(), Map.copyOf(combinedMeta));
        return new Merge(combined, added, List.copyOf(skipped));
    }

    private static <T> List<T> concat(List<T> left, List<T> right) {
        return Stream.concat(left.stream(), right.stream()).toList();
    }

    private static final class Table<T> {
        private final List<Skip> skipped;
        private final String section;
        private final List<T> old;
        private final Input previous;
        private final Input incoming;
        private final Function<T, String> key;
        private final Map<String, T> existing = new HashMap<>();
        private final Set<String> accepted = new HashSet<>();
        private final List<T> added = new ArrayList<>();
        private final Map<Predicate<T>, String> conflicts = new LinkedHashMap<>();

        Table(List<Skip> skipped, String section, Input previous, Input incoming,
              Function<Input, List<T>> rows, Function<T, String> key) {
            this.skipped = skipped;
            this.section = section;
            this.previous = previous;
            this.incoming = incoming;
            this.old = rows.apply(previous);
            this.key = key;
            old.forEach(row -> existing.put(key.apply(row), row));
        }

        private String sourceId(T row) {
            return row instanceof Source source ? source.connector_id() : key.apply(row);
        }

        private boolean matches(T current, T row) {
            if (!current.equals(row)) return false;
            // Legacy rows may have no provenance. Only compare fields supplied by both sides.
            var stored = previous.meta(section, sourceId(row));
            var supplied = incoming.meta(section, sourceId(row));
            return supplied.entrySet().stream().allMatch(e -> !stored.containsKey(e.getKey())
                    || Objects.equals(stored.get(e.getKey()), e.getValue()));
        }

        Map<String, Map<String, Object>> addedMetadata() {
            var result = new HashMap<String, Map<String, Object>>();
            for (T row : added) {
                String id = sourceId(row);
                var meta = incoming.meta(section, id);
                if (!meta.isEmpty()) result.put(id, meta);
            }
            return Map.copyOf(result);
        }

        <K> void reserve(List<T> rows, Function<T, K> index, String reason) {
            var occupied = new HashSet<K>();
            rows.forEach(row -> occupied.add(index.apply(row)));
            conflicts.put(row -> occupied.contains(index.apply(row)), reason);
        }

        void offer(T row, boolean parentsAccepted) {
            String id = key.apply(row);
            T current = existing.get(id);
            if (!parentsAccepted) {
                skipped.add(new Skip(section, id, DEPENDENCY));
            } else if (current != null) {
                // A matching parent may support new children. A conflicting one must not.
                boolean same = matches(current, row);
                if (same) accepted.add(id);
                skipped.add(new Skip(section, id, same ? DUPLICATE : CONFLICT));
            } else {
                for (var rule : conflicts.entrySet()) {
                    if (rule.getKey().test(row)) {
                        skipped.add(new Skip(section, id, rule.getValue()));
                        return;
                    }
                }
                added.add(row);
                accepted.add(id);
            }
        }

        void retain(Predicate<T> used) {
            added.removeIf(row -> {
                if (used.test(row)) return false;
                String id = key.apply(row);
                accepted.remove(id);
                skipped.add(new Skip(section, id, "无可合并的关联任务"));
                return true;
            });
        }

        boolean accepted(String id) { return accepted.contains(id); }
        List<T> added() { return List.copyOf(added); }
        List<T> combined() { return concat(old, added); }
    }
}
