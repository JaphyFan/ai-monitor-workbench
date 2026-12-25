package com.japhy.demo.analysis.infrastructure;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.japhy.demo.analysis.application.LiveProvider;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class LiveGrantTest {
    private static final String CONFIG = "a".repeat(64);
    private static final String VALID = """
        {"authorizationId":"fc4e15c6-29a4-4f26-a42f-f56c143f2291","workspaceId":"5bfd9739-c4ee-45ec-95ad-ad085734eabf",
         "generation":1,"task":"sample","capture":"sample","inputDigest":"%s","configDigest":"%s",
         "expiresAt":"2030-01-01T00:00:00Z","maxCalls":1,"inputTokenBound":30000,"contextTokens":35000,
         "modelOutputLimit":5000,"currency":"USD","inputPerMillion":1,"outputPerMillion":10,"maxCost":0.08}
        """.formatted("b".repeat(64),CONFIG);

    @Test void rejectsMissingAmbiguousAndMalformedGrants(@TempDir Path dir) throws IOException {
        Path path = dir.resolve("grant.json");
        var grants = new FileGrantSource(path.toString());
        assertTrue(grants.current().isEmpty());
        for (String invalid : List.of(VALID + "{}", VALID + " ".repeat(8192),
                VALID.replace("0.08}", "0.08,\"extra\":true}"),
                VALID.replace("0.08}", "0.08,\"maxCalls\":1}"),
                VALID.replace("\"maxCalls\":1,", ""), VALID.replace(":35000", ":\"35000\""))) {
            Files.writeString(path,invalid);
            assertTrue(grants.current().isEmpty());
        }
    }

    @Test void requiresANonExpiredSingleUseGrantWithinModelAndBudgetLimits(@TempDir Path dir) throws IOException {
        Path path = dir.resolve("grant.json");
        var grants = new FileGrantSource(path.toString());
        var model = mock(LiveProvider.class);
        when(model.configDigest()).thenReturn(CONFIG);
        when(model.maxOutputTokens()).thenReturn(5000);
        var expires = Instant.parse("2030-01-01T00:00:00Z");
        var now = expires.minusSeconds(1);
        Files.writeString(path,VALID);
        var permit = grants.current().orElseThrow().permit();
        assertTrue(permit.valid(now,model));
        assertFalse(permit.valid(expires,model));
        for (String invalid : List.of(VALID.replace(CONFIG,"c".repeat(64)), VALID.replace("0.08","0.079999"),
                VALID.replace(":35000",":34999"), VALID.replace(":5000",":4999"),
                VALID.replace("\"maxCalls\":1","\"maxCalls\":2"))) {
            Files.writeString(path,invalid);
            assertFalse(grants.current().orElseThrow().permit().valid(now,model));
        }
    }
}
