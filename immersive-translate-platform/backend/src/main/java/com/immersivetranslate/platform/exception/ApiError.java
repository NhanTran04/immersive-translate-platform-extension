package com.immersivetranslate.platform.exception;

import java.time.Instant;
import java.util.List;

public record ApiError(
        String message,
        int status,
        String path,
        Instant timestamp,
        List<String> details
) {
    public static ApiError of(String message, int status, String path, List<String> details) {
        return new ApiError(message, status, path, Instant.now(), details);
    }
}

