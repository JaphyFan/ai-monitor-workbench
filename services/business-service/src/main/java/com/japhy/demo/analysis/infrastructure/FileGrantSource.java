package com.japhy.demo.analysis.infrastructure;

import com.japhy.demo.analysis.application.GrantSource;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.json.JsonMapper;

@Component
final class FileGrantSource implements GrantSource {
    private static final int LIMIT = 8192;
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
            .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
            .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS)
            .build();
    private final String location;

    FileGrantSource(@Value("${monitor.ai.authorization-file:}") String location) {
        this.location = location;
    }

    // Re-read on each check so removal or replacement takes effect for queued work.
    public Optional<Grant> current() {
        if (location.isBlank()) return Optional.empty();
        try {
            Path path = Path.of(location);
            if (!path.isAbsolute() || !Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS))
                return Optional.empty();
            try (var stream = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
                var bytes = stream.readNBytes(LIMIT + 1);
                if (bytes.length > LIMIT) return Optional.empty();
                var permit = JSON.readValue(bytes, Permit.class);
                if (permit == null) return Optional.empty();
                String digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
                return Optional.of(new Grant(permit, digest));
            }
        } catch (Exception invalid) {
            // Neither the file name, raw JSON, nor parser diagnostics may reach logs or clients.
            return Optional.empty();
        }
    }
}
