package com.japhy.demo.analysis;

import static com.japhy.demo.monitoring.Catalog.*;
import java.util.List;

public interface Results {
    record Checked(Result value, String problem) {}
    void seed(Input input,List<Capture> captures,long revision);
    List<Result> imported();
    List<Result> recovered();
    List<Checked> versions(String task);
    List<Checked> summaries(List<Task> tasks);
}
