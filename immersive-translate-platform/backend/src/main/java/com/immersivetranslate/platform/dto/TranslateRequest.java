package com.immersivetranslate.platform.dto;

import jakarta.validation.constraints.NotBlank;

public record TranslateRequest(
        @NotBlank(message = "text is required")
        String text,

        String source,

        @NotBlank(message = "target is required")
        String target,

        String context
) {
    public String normalizedSource() {
        return source == null || source.isBlank() ? "auto" : source.trim();
    }

    public String normalizedTarget() {
        return target.trim();
    }

    public String normalizedText() {
        return text.trim();
    }

    public String normalizedContext() {
        if (context == null || context.isBlank()) {
            return "";
        }
        String value = context.trim();
        return value.length() > 2000 ? value.substring(0, 2000) : value;
    }
}
