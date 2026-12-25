package com.japhy.demo.workbench.interfaces;

import com.japhy.demo.analysis.Playback;
import com.japhy.demo.audit.ReportService;
import com.japhy.demo.workbench.application.WorkbenchService;
import jakarta.servlet.http.HttpServletRequest;
import java.time.DateTimeException;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.dao.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequestMapping("/api/v1/workbench")
class WorkbenchController {
    private static final JsonMapper COMMANDS=JsonMapper.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .enable(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
            .enable(DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES)
            .build();
    private final WorkbenchService service;
    private final ReportService reports;
    WorkbenchController(WorkbenchService service,ReportService reports){
        this.service=service;
        this.reports=reports;
    }

    @GetMapping("/inspections")
    ResponseEntity<?> inspections(HttpServletRequest request,@RequestParam(defaultValue="") String history) {
        return reply(request,()->{
            if(request.getParameterMap().entrySet().stream()
                    .anyMatch(e->!e.getKey().equals("history") || e.getValue().length!=1))
                throw new IllegalArgumentException();
            return service.executions(history);
        });
    }

    @GetMapping("/reports")
    ResponseEntity<?> corrected(HttpServletRequest request) {
        return reply(request,reports::corrected);
    }

    @PostMapping(value="/reports",consumes="application/json")
    ResponseEntity<?> report(HttpServletRequest request,@RequestBody(required=false) byte[] body) {
        return reply(request,()->{
            if(body==null || body.length>4096) throw new IllegalArgumentException();
            var node=COMMANDS.readTree(body);
            for(String name:List.of("action","preview"))
                if(!node.path(name).isString()) throw new IllegalArgumentException();
            for(String name:List.of("brand","platform","day","at"))
                if(!node.path("key").path(name).isString()) throw new IllegalArgumentException();
            return reports.review(COMMANDS.treeToValue(node,ReportService.Request.class));
        });
    }

    @GetMapping
    ResponseEntity<?> read(HttpServletRequest request,@RequestParam(defaultValue="") String asset,
        @RequestParam(defaultValue="") String platform,@RequestParam(defaultValue="") String from,
        @RequestParam(defaultValue="") String to,@RequestParam(defaultValue="") String scanId) {
        return reply(request,()->service.read(asset,platform,from,to,scanId));
    }
    @GetMapping("/detail")
    ResponseEntity<?> detail(HttpServletRequest request,@RequestParam(defaultValue="") String task) {
        return reply(request,()->service.taskDetail(task));
    }
    @GetMapping("/operations")
    ResponseEntity<?> operation(HttpServletRequest request,@RequestParam(defaultValue="") String id) {
        return reply(request,()->{
            var key=UUID.fromString(id);
            if(!key.toString().equalsIgnoreCase(id)) throw new IllegalArgumentException();
            return service.operation(key);
        });
    }
    private static final int MAX_UPLOAD=2*1024*1024+4096;

    @PostMapping(value="/imports/preview",consumes="application/json")
    ResponseEntity<?> preview(HttpServletRequest request){
        return reply(request,()->service.preview(upload(request,WorkbenchService.FileRequest.class)));
    }

    @PostMapping(value="/imports/confirm",consumes="application/json")
    ResponseEntity<?> confirm(HttpServletRequest request){
        return reply(request,()->service.confirm(upload(request,WorkbenchService.Confirmation.class)));
    }

    private <T> T upload(HttpServletRequest request,Class<T> type) {
        try {
            if(request.getContentLengthLong()>MAX_UPLOAD)throw new IllegalArgumentException();
            byte[] body=request.getInputStream().readNBytes(MAX_UPLOAD+1);
            if(body.length>MAX_UPLOAD)throw new IllegalArgumentException();
            var node=COMMANDS.readTree(body);
            if(!node.path("file").isString() || !node.path("demo").isBoolean())throw new IllegalArgumentException();
            if(type==WorkbenchService.Confirmation.class) {
                if(!node.path("digest").isString())throw new IllegalArgumentException();
                validateCommand(node.path("command"));
            }
            return COMMANDS.treeToValue(node,type);
        } catch(java.io.IOException e){throw new IllegalArgumentException();}
    }

    private static void validateCommand(JsonNode node) {
        if(!node.isObject() || !node.path("revision").isIntegralNumber())
            throw new IllegalArgumentException();
        for(String name:List.of("id","action","analysisMode","task","capture","at","asset","platform","from","to"))
            if(!node.path(name).isString())throw new IllegalArgumentException();
        var id=node.get("id").asString();
        if(!UUID.fromString(id).toString().equalsIgnoreCase(id))throw new IllegalArgumentException();
    }

    @PostMapping(value="/commands",consumes="application/json")
    ResponseEntity<?> command(HttpServletRequest request,@RequestBody(required=false) byte[] body){
        return reply(request,()->{
            if(body==null || body.length>4096) throw new IllegalArgumentException();
            var node=COMMANDS.readTree(body);
            validateCommand(node);
            return service.execute(COMMANDS.treeToValue(node,WorkbenchService.Command.class));
        });
    }
    private ResponseEntity<?> reply(HttpServletRequest request,Supplier<Object> action) {
        String header=request.getHeader("X-Request-ID");
        String id=header!=null && header.matches("[A-Za-z0-9-]{1,64}")?header:UUID.randomUUID().toString();
        if(request.getHeader("Origin")!=null || request.getHeader("Sec-Fetch-Site")!=null ||
                !"workbench".equals(request.getHeader("X-Local-Client")))return error(id,403,"LOCAL_ONLY");
        try {
            return ResponseEntity.ok().header("X-Request-ID",id).header("Cache-Control","no-store")
                    .body(Map.of("requestId",id,"data",action.get()));
        } catch (Playback.NotAllowed e) { return error(id,403,"LIVE_NOT_ALLOWED"); }
        catch (IllegalArgumentException|DateTimeException|JacksonException e) { return error(id,400,"INVALID_INPUT"); }
        catch (NoSuchElementException e) { return error(id,404,"NOT_FOUND"); }
        catch (IllegalStateException|DataIntegrityViolationException e) { return error(id,409,"CONFLICT"); }
        catch (DataAccessException e) { return error(id,503,"UNAVAILABLE"); }
    }
    private ResponseEntity<?> error(String id,int status,String code){
        return ResponseEntity.status(status).header("X-Request-ID",id).header("Cache-Control","no-store")
                .body(Map.of("requestId",id,"code",code));
    }
}
