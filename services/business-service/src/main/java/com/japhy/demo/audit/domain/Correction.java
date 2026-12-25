package com.japhy.demo.audit.domain;

import com.japhy.demo.audit.Reports.*;
import java.util.List;

public final class Correction {
    public static final int RULE = 2;
    public static final String BASIS = "按快照生成时的有效明细重新计算";
    private Correction() {}

    public static void validate(String action, String preview) {
        switch (action) {
            case "detail", "recalculate" -> {
                if (!preview.isEmpty()) throw new IllegalArgumentException();
            }
            case "confirm" -> {
                if (!preview.matches("[0-9a-f]{64}")) throw new IllegalArgumentException();
            }
            default -> throw new IllegalArgumentException();
        }
    }

    // Replays of the same confirmation return its saved edition. A competing change needs review.
    public static boolean shouldAppend(List<History> history, String submitted, String current) {
        for (var saved : history) {
            if (saved.edition().rule() == RULE) {
                if (saved.preview().equals(submitted)) return false;
                throw new IllegalStateException();
            }
        }
        if (!submitted.equals(current)) throw new IllegalStateException();
        return true;
    }
}
