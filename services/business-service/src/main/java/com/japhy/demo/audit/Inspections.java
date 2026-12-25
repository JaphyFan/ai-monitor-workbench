package com.japhy.demo.audit;

import com.japhy.demo.monitoring.Catalog.*;
import java.time.LocalDateTime;
import java.util.*;

public interface Inspections {
    void seed(List<Report> reports,long revision);
    List<Report> reports();
    List<LocalDateTime> inspectionMoments(Batch batch);
    boolean hasReports(LocalDateTime through);
    List<Review.Reconciliation> reconcile(Review.Scope scope,LocalDateTime at);
    void record(UUID id,Batch batch,Review.Scope scope,Review.Scan result,boolean failed);
    Optional<Review.Scan> find(UUID id,Batch batch,Review.Scope scope);
}
