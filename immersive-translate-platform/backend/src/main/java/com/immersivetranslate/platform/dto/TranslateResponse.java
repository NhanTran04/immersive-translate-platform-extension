package com.immersivetranslate.platform.dto;

public record TranslateResponse(
        String translatedText,
        String source,
        String target,
        boolean cached
) {
}

