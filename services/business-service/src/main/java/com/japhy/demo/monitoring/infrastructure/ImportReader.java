package com.japhy.demo.monitoring.infrastructure;

import static com.japhy.demo.monitoring.Catalog.*;
import com.japhy.demo.monitoring.Catalog;
import com.japhy.demo.monitoring.Imports;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.*;
import tools.jackson.databind.json.JsonMapper;

final class ImportReader {
    private ImportReader() {}
    private static final JsonMapper JSON=JsonMapper.builder()
        .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
        .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();

    static Catalog.Package read(String text) {
        byte[] bytes=text.getBytes(StandardCharsets.UTF_8);
        require(bytes.length>0 && bytes.length<=1048576,"请选择不超过 1 MiB 的 JSON 文件");
        JsonNode root;
        try { root=JSON.readTree(text); }
        catch (tools.jackson.core.JacksonException e) {
            throw new IllegalArgumentException("JSON 格式错误，请检查语法和重复字段");
        }
        require(root.isObject() && root.size()==9,"请提供包含九类数据的完整 seed_all.json 文件");
        var input=new Input(rows(root,"connectors",Source.class),rows(root,"assets",Asset.class),
                rows(root,"intents",Intent.class),rows(root,"expected_tasks",Task.class),
                rows(root,"task_attempts",Attempt.class),rows(root,"collection_records",Capture.class),
                rows(root,"analysis_results",Result.class),rows(root,"recovery_fixtures",Fixture.class),
                rows(root,"metric_snapshots",Report.class),metadata(root));
        validate(input);
        try {
            return Imports.packageOf(input,HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)));
        } catch(NoSuchAlgorithmException e) {throw new IllegalStateException(e);}
    }

    private static void require(boolean ok,String message) {
        if(!ok)throw new IllegalArgumentException(message);
    }

    // These optional columns are kept out of the public configuration and task DTOs.
    record Metadata(String section, String id, String... fields) {}
    private static final List<Metadata> PROVENANCE = List.of(
            new Metadata("connectors","connector_id","auth_mode","connector_type","note"),
            new Metadata("assets","asset_id","industry","reference_claim"),
            new Metadata("intents","intent_id","language"),
            new Metadata("expected_tasks","task_key","priority"),
            new Metadata("task_attempts","attempt_id","retry_count","worker_id","source_mode"),
            new Metadata("collection_records","capture_id","source_kind"),
            new Metadata("analysis_results","result_id","model_name","sentiment"),
            new Metadata("recovery_fixtures","task_key","expected_mentioned","notes","recovery_mode"));

    static Metadata columns(String section) {
        return PROVENANCE.stream().filter(spec -> spec.section().equals(section)).findFirst().orElseThrow();
    }

    private static Map<String, Map<String, Map<String, Object>>> metadata(JsonNode root) {
        var result = new HashMap<String, Map<String, Map<String, Object>>>();
        for (var spec : PROVENANCE) {
            var section = new HashMap<String, Map<String, Object>>();
            for (var row : root.path(spec.section())) {
                var id = row.path(spec.id()).asString();
                if (spec.section().equals("assets") && row.hasNonNull("asset_type")) {
                    String type = id.equals(row.path("brand_id").asString()) ? "brand" : "product";
                    require(type.equals(row.path("asset_type").asString()),"资产类型与品牌归属不符 " + id);
                }
                var fields = new HashMap<String, Object>();
                for (var field : spec.fields()) {
                    if (!row.hasNonNull(field)) continue;
                    var value = row.path(field);
                    String error = spec.section() + " 的 " + field + " 格式错误 " + id;
                    switch (field) {
                        case "retry_count" -> {
                            require(value.isIntegralNumber() && value.canConvertToInt() && value.asInt() >= 0, error);
                            fields.put(field, value.asInt());
                        }
                        case "expected_mentioned" -> {
                            require(value.isBoolean(), error);
                            fields.put(field, value.asBoolean());
                        }
                        default -> {
                            require(value.isString() && clean(value.asString()), error);
                            fields.put(field, value.asString());
                        }
                    }
                }
                if (!fields.isEmpty()) section.put(id, Map.copyOf(fields));
            }
            if (!section.isEmpty()) result.put(spec.section(), Map.copyOf(section));
        }
        return Map.copyOf(result);
    }
    private static final Set<String> RUNTIME=Set.of("action","before_state","after_state","capture_id","result_version");
    private static <T> List<T> rows(JsonNode root,String section,Class<T> type) {
        var array=root.path(section);
        require(array.isArray(),section+" 应为数组");
        var result=new ArrayList<T>();
        var fields=type.getRecordComponents();
        var allowed=new HashSet<String>();
        for (var field : fields) allowed.add(field.getName());
        for (var spec : PROVENANCE) {
            if (spec.section().equals(section)) Collections.addAll(allowed, spec.fields());
        }
        if (type==Asset.class) allowed.add("asset_type");
        for(var row:array) {
            var label=section+" 第 "+(result.size()+1)+" 项";
            require(row.isObject(),label+" 应为对象");
            require(allowed.containsAll(row.propertyNames()),label+" 包含未知字段，请按样本格式修正");
            for(var field:fields) {
                String key=field.getName();
                var v=row.path(key);
                if(type==Attempt.class && RUNTIME.contains(key)) {
                    require(v.isMissingNode() || v.isNull(),label+" 不能填写运行状态 "+key);
                    continue;
                }
                Class<?> t=field.getType();
                boolean valid;
                if((key.equals("finished_at") || key.equals("http_status")) && v.isNull())valid=true;
                else if(t==boolean.class || t==Boolean.class)valid=v.isBoolean();
                else if(t==Integer.class || t==int.class)valid=v.isIntegralNumber() && v.canConvertToInt() && v.asInt()>=0;
                else if(t==long.class)valid=v.isIntegralNumber() && v.canConvertToInt() && v.asInt()>0;
                else if(t==Double.class)valid=v.isNumber() && Double.isFinite(v.asDouble()) || v.isString() && v.asString().isEmpty() || v.isNull();
                else if(t==List.class)valid=v.isArray() && v.valueStream().allMatch(x->x.isString() && clean(x.asString()));
                else valid=v.isString() && clean(v.asString()) &&
                    (key.equals("finished_at") || key.equals("error_code") || !v.asString().isBlank()) &&
                    (!(key.endsWith("_id") || key.equals("platform") || key.equals("task_key")) || v.asString().length()<=200);
                require(valid,label+" 的 "+key+" 缺失或格式错误");
            }
            try {result.add(JSON.treeToValue(row,type));}
            catch(RuntimeException e){throw new IllegalArgumentException(label+" 字段类型或日期格式错误");}
        }
        return List.copyOf(result);
    }
    private static boolean clean(String value) {
        return value.indexOf(0)<0 && value.codePoints().noneMatch(c->c>=0xd800 && c<=0xdfff);
    }
    private static boolean url(String value) {
        try {
            var uri=URI.create(value);
            return uri.getHost()!=null && Set.of("http","https").contains(uri.getScheme());
        }catch(IllegalArgumentException e){return false;}
    }
    private static boolean timestamp(LocalDateTime value) {
        return value != null && value.getYear() > 0 && value.getYear() <= 9999 && value.getNano() % 1000 == 0;
    }
    private static void validate(Input d) {
        require(!d.expected_tasks().isEmpty(),"expected_tasks 至少需要一项任务");
        var ids=new HashSet<String>();
        for(var c:d.connectors())require(ids.add(c.connector_id()) && c.collection_mode().equals("offline_fixture")
            && c.endpoint().startsWith("fixture://") && !c.platform().contains("|"),"连接器重复或非离线配置 "+c.connector_id());
        var assets=new HashMap<String,Asset>();
        for(var a:d.assets())assets.put(a.asset_id(),a);
        for(var a:d.assets()){
            var b=assets.get(a.brand_id());
            require(b!=null && b.asset_id().equals(b.brand_id()) && b.tenant_id().equals(a.tenant_id())
                    && !a.asset_id().contains("|"),"品牌归属错误 "+a.asset_id());
        }
        for(var q:d.intents())require(assets.containsKey(q.asset_id()),"提问归属错误 "+q.intent_id());
        // Runtime ids are globally unique even across archived reset generations.
        String uuid="[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}";
        for(var a:d.task_attempts())require(!a.attempt_id().matches(uuid),"尝试编号使用了系统保留格式");
        for(var c:d.collection_records())require(!c.capture_id().matches("MOCK-"+uuid),"回答编号使用了系统保留格式");
        for(var r:d.analysis_results())require(!r.result_id().matches("RESULT-"+uuid),"分析编号使用了系统保留格式");
        var groups=new HashSet<List<?>>();
        for(var t:d.expected_tasks()) {
            require(t.business_date().getYear()>=1000 && t.business_date().getYear()<9999,"任务日期超出范围");
            groups.add(List.of(t.brand_id(),t.platform(),t.business_date()));
        }
        var keys=new HashSet<List<?>>();
        for(var a:d.task_attempts())require(a.attempt_no()>0 && a.attempt_no()<Integer.MAX_VALUE &&
                keys.add(List.of(a.task_key(),a.attempt_no())) &&
                timestamp(a.queued_at()) && (a.finished_at()==null ||
                        timestamp(a.finished_at()) && !a.finished_at().isBefore(a.queued_at())) &&
                Set.of("queued","running","completed","analysis_failed","collection_failed").contains(a.state()),
                "尝试序号重复、时间或状态错误 "+a.attempt_id());
        var captured=new HashMap<String,LocalDateTime>();
        for(var c:d.collection_records())captured.put(c.capture_id(),c.captured_at());
        for(var c:d.collection_records())require(timestamp(c.captured_at()) && url(c.source_url())
                && c.raw_answer().length()<=4096 &&
                (c.http_status()==null || c.http_status()>=100 && c.http_status()<=599),
                "回答时间、来源、HTTP 状态或原文长度错误 "+c.capture_id());
        for(var f:d.recovery_fixtures())require(url(f.source_url()) && f.raw_answer().length()<=4096,
                "补采来源或原文长度错误 "+f.task_key());
        keys.clear();
        for(var r:d.analysis_results()){
            require("seed_mock".equals(r.model_mode()),"仅支持 seed_mock 离线分析 "+r.result_id());
            var time=captured.get(r.capture_id());
            require(time!=null && timestamp(r.analyzed_at()) && !r.analyzed_at().isBefore(time),
                    "采集记录缺失、时间格式错误或分析早于采集 "+r.result_id());
            require(r.result_version()>0 && r.result_version()<Integer.MAX_VALUE &&
                keys.add(List.of(r.task_key(),r.result_version())) && r.citation_urls().stream().allMatch(ImportReader::url),
                "分析版本重复或引用格式错误 "+r.result_id());
        }
        keys.clear();
        for(var r:d.metric_snapshots())require(groups.contains(List.of(r.brand_id(),r.platform(),r.business_date()))
                && timestamp(r.generated_at()) && r.generated_at().getNano()==0 &&
                keys.add(List.of(r.brand_id(),r.platform(),r.business_date(),r.generated_at())),
                "报表归属、生成时间或唯一键错误 "+r.brand_id());
    }
}
