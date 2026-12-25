package com.japhy.demo.monitoring.domain;

import static com.japhy.demo.monitoring.Catalog.*;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;

public final class Plan {
    private Plan() {}
    private static <T> Map<String,T> unique(List<T> rows, Function<T,String> key) {
        var table = new LinkedHashMap<String,T>();
        for (T row : rows) {
            String id = key.apply(row);
            if (id == null || id.isBlank() || table.putIfAbsent(id,row) != null)
                throw new IllegalArgumentException("记录缺失或重复 " + id);
        }
        return table;
    }

    public static List<Task> generate(Input d, List<LocalDate> days) {
        var assets = unique(d.assets(), Asset::asset_id);
        var questions = unique(d.intents(), Intent::asset_id);
        var sources = unique(d.connectors(), Source::platform);
        unique(d.intents(), Intent::intent_id);
        var expected = unique(d.expected_tasks(), Task::task_key);
        List<Task> tasks = new ArrayList<>();
        for (var a : assets.values()) {
            if (!a.active()) continue;
            var q = questions.get(a.asset_id());
            var brand = assets.get(a.brand_id());
            if (brand == null || !brand.tenant_id().equals(a.tenant_id()) || q == null || q.question().isBlank())
                throw new IllegalArgumentException("品牌归属或提问错误 " + a.asset_id());
            for (var source : sources.values()) {
                if (!source.enabled()) continue;
                for (var day : days) {
                    String key = String.join("|",a.asset_id(),source.platform(),day.toString());
                    Task row = new Task(key,a.asset_id(),a.brand_id(),a.tenant_id(),q.intent_id(),
                            source.platform(),day,q.question(),day.plusDays(2).atTime(12,0));
                    if (!row.equals(expected.remove(key))) throw new IllegalArgumentException("计划不一致 " + key);
                    tasks.add(row);
                }
            }
        }
        if (!expected.isEmpty()) throw new IllegalArgumentException("额外任务 " + expected.keySet().iterator().next());
        var plan = unique(tasks,Task::task_key);
        var caps = unique(d.collection_records(),Capture::capture_id);
        for (var c : caps.values()) {
            Task t = plan.get(c.task_key());
            if (t==null || !t.asset_id().equals(c.asset_id()) || !t.platform().equals(c.platform())
                || !t.business_date().equals(c.business_date()) || !t.intent_id().equals(c.intent_id())
                || !t.question().equals(c.question())) throw new IllegalArgumentException("采集关联错误 " + c.capture_id());
        }
        for (var a : unique(d.task_attempts(),Attempt::attempt_id).values())
            if (!plan.containsKey(a.task_key())) throw new IllegalArgumentException("尝试关联错误 " + a.attempt_id());
        for (var r : unique(d.analysis_results(),Result::result_id).values()) {
            var c = caps.get(r.capture_id());
            if (c == null || !c.task_key().equals(r.task_key()))
                throw new IllegalArgumentException("分析关联错误 " + r.result_id());
        }
        for (String key : unique(d.recovery_fixtures(), Fixture::task_key).keySet())
            if (!plan.containsKey(key)) throw new IllegalArgumentException("补采关联错误 " + key);
        return tasks;
    }
}
