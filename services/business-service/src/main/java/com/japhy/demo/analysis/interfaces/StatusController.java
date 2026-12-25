package com.japhy.demo.analysis.interfaces;

import java.util.UUID;
import com.japhy.demo.analysis.Playback;
import com.japhy.demo.analysis.application.ReplayService;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ProblemDetail;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
public class StatusController {
    private final ReplayService service;
    private final Playback playback;
    public StatusController(ReplayService service, Playback playback) {
        this.service = service;
        this.playback = playback;
    }

    public record Status(long pending, String mode, String requestId, String liveState, String liveModel, String liveIssue) {}

    @GetMapping("/api/v1/status")
    public ResponseEntity<?> status(@RequestHeader(value="X-Request-ID", required=false) String requestId) {
        String id = requestId != null && requestId.matches("[a-zA-Z0-9-]{1,64}")
                ? requestId : UUID.randomUUID().toString();
        try {
            long pending = service.pending();
            var live = playback.status();
            return ResponseEntity.ok().header("X-Request-ID", id)
                    .body(new Status(pending, "mock", id, live.liveState(), live.liveModel(), live.liveIssue()));
        } catch (DataAccessException ex) {
            LoggerFactory.getLogger(getClass()).atWarn().addKeyValue("requestId", id)
                    .log("QUEUE_UNAVAILABLE");
            var problem = ProblemDetail.forStatus(HttpStatus.SERVICE_UNAVAILABLE);
            problem.setProperty("code", "QUEUE_UNAVAILABLE");
            problem.setProperty("requestId", id);
            return ResponseEntity.status(503).header("X-Request-ID", id).body(problem);
        }
    }
}
