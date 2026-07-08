package com.immersivetranslate.platform.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record GeminiPart(
        String text,
        GeminiPartInlineData inlineData
) {
    public GeminiPart(String text) {
        this(text, null);
    }

    public static GeminiPart inlineImage(String mimeType, String data) {
        return new GeminiPart(null, new GeminiPartInlineData(mimeType, data));
    }

    public record GeminiPartInlineData(
            String mimeType,
            String data
    ) {
    }
}
