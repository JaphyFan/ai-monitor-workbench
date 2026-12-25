package com.japhy.demo.analysis.application;

import org.junit.jupiter.api.Test;
import static org.mockito.Mockito.*;
import java.util.UUID;

class AnalysisServiceTest {
    private final QueuePort queue = mock(QueuePort.class);
    private final QueuePort.Claim job = new QueuePort.Claim(UUID.randomUUID(), 1, "sample");

    @Test void timeoutIsRetryable() {
        var service = new AnalysisService(queue, sample -> {
            Thread.sleep(5000);
            return new DraftProvider.Draft(sample);
        });
        try {
            service.process(job, 20);
            verify(queue).retry(job);
            verifyNoMoreInteractions(queue);
        } finally {
            service.stop();
        }
    }

    @Test void fabricatedEvidenceIsRejected() {
        var service = new AnalysisService(queue, sample -> new DraftProvider.Draft("fabricated"));
        try {
            service.process(job, 1000);
            verify(queue).reject(job);
            verifyNoMoreInteractions(queue);
        } finally {
            service.stop();
        }
    }
}
