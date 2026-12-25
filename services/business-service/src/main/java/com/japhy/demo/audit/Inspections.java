package com.japhy.demo.audit;

import com.japhy.demo.monitoring.Catalog.*;
import java.time.LocalDateTime;
import java.util.*;

public interface Inspections {
    record Execution(UUID id,String createdAt,String time,boolean manual,int total,int missing,
                     int differenceCount,Review.Scan scan) {}
    List<Execution> executions(Batch batch,Optional<UUID> id);
    void seed(List<Report> reports,long revision);
    List<Report> reports();
    boolean hasReports(LocalDateTime through);
    List<Review.Reconciliation> reconcile(Review.Scope scope,LocalDateTime at);
    void record(UUID id,Batch batch,Review.Scope scope,Review.Scan result);
    Optional<Review.Scan> find(Optional<UUID> id,Batch batch,Review.Scope scope);
}
