package com.immersivetranslate.platform.dto;

public record SubtitleOcrResponse(
        String originalText,
        String translatedText,
        boolean detected,
        String provider
) {
}
