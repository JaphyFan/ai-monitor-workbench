package com.japhy.demo.analysis.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** A server-side, single-use grant. The operator verifies pricing and token bounds for this exact input. */
public interface GrantSource {
    record Permit(UUID authorizationId, UUID workspaceId, int generation, String task, String capture,
                  String inputDigest, String configDigest, Instant expiresAt, int maxCalls,
                  int inputTokenBound, int contextTokens, int modelOutputLimit,
                  String currency, BigDecimal inputPerMillion, BigDecimal outputPerMillion, BigDecimal maxCost) {

        public boolean valid(Instant now, LiveProvider provider) {
            if (provider == null || authorizationId == null || workspaceId == null || generation <= 0
                    || task == null || task.isBlank() || capture == null || capture.isBlank()
                    || inputDigest == null || !inputDigest.matches("[0-9a-f]{64}")
                    || !provider.configDigest().equals(configDigest) || maxCalls != 1
                    || expiresAt == null || !now.isBefore(expiresAt)
                    || inputTokenBound <= 0 || provider.maxOutputTokens() > modelOutputLimit
                    || (long) inputTokenBound + provider.maxOutputTokens() > contextTokens
                    || currency == null || !currency.matches("[A-Z]{3}")
                    || !amount(inputPerMillion) || !amount(outputPerMillion) || !amount(maxCost)) return false;
            var cost = inputPerMillion.multiply(BigDecimal.valueOf(inputTokenBound))
                    .add(outputPerMillion.multiply(BigDecimal.valueOf(provider.maxOutputTokens())));
            return cost.compareTo(maxCost.movePointRight(6)) <= 0;
        }

        private static boolean amount(BigDecimal value) {
            return value != null && value.signum() >= 0 && value.precision() <= 24
                    && value.scale() >= 0 && value.scale() <= 12;
        }
    }
    record Grant(Permit permit, String digest) {}
    Optional<Grant> current();
}
