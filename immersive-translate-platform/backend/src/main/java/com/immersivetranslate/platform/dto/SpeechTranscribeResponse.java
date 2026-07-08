package com.immersivetranslate.platform.dto;

public record SpeechTranscribeResponse(
        String text,
        boolean detected,
        String provider
) {
}
