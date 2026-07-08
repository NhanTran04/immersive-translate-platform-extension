package com.immersivetranslate.platform.dto;

import jakarta.validation.constraints.NotBlank;

public record SpeechTranscribeRequest(
        @NotBlank(message = "audioDataUrl is required")
        String audioDataUrl,

        String language
) {
    public String normalizedLanguage() {
        return language == null || language.isBlank() ? "auto" : language.trim();
    }
}
