package com.japhy.demo.analysis.interfaces;

import com.japhy.demo.analysis.application.ReplayService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name="monitor.worker",matchIfMissing=true)
class ReplayWorker {
    private final ReplayService service;
    ReplayWorker(ReplayService service){this.service=service;}
    @Scheduled(fixedDelay=250)
    public void run(){service.poll();}
}
