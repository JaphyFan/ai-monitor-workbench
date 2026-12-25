package com.japhy.demo.analysis.application;

import java.util.concurrent.*;
import org.springframework.stereotype.Service;
import jakarta.annotation.PreDestroy;

@Service
public class AnalysisService {
    private final QueuePort queue;
    private final DraftProvider provider;
    private final ExecutorService calls = new ThreadPoolExecutor(
            1, 1, 0L, TimeUnit.SECONDS, new SynchronousQueue<>());

    public AnalysisService(QueuePort queue, DraftProvider provider) {
        this.queue = queue;
        this.provider = provider;
    }

    public long pending() {
        return queue.pending();
    }

    public void poll() {
        queue.claim().ifPresent(job -> process(job, 3000));
    }

    void process(QueuePort.Claim job, long timeoutMillis) {
        Future<DraftProvider.Draft> call = null;
        try {
            call = calls.submit(() -> provider.analyze(job.sample()));
            String evidence = call.get(timeoutMillis, TimeUnit.MILLISECONDS).evidence();
            if (evidence == null || evidence.isBlank() || !job.sample().contains(evidence)) {
                queue.reject(job);
                return;
            }
            queue.complete(job, evidence);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            queue.retry(job);
        } catch (TimeoutException | ExecutionException | RejectedExecutionException ex) {
            queue.retry(job);
        } finally {
            if (call != null) call.cancel(true);
        }
    }

    @PreDestroy
    public void stop() {
        calls.shutdownNow();
    }
}
