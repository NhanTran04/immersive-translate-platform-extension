package com.immersivetranslate.platform.dto;

public record LibreTranslateRequest(
        String q,
        String source,
        String target,
        String format
) {
}

