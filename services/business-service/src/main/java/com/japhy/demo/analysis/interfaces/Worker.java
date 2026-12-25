package com.japhy.demo.analysis.interfaces;

import com.japhy.demo.analysis.application.AnalysisService;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;

@Component
@ConditionalOnProperty(name="monitor.worker", matchIfMissing=true)
public class Worker {
    private final AnalysisService service;
    public Worker(AnalysisService service) {
        this.service = service;
    }

    @Scheduled(fixedDelay=2000)
    public void run() {
        service.poll();
    }
}
