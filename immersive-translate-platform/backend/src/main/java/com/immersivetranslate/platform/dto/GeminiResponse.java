package com.immersivetranslate.platform.dto;

import java.util.List;

public record GeminiResponse(
        List<GeminiCandidate> candidates
) {
}

