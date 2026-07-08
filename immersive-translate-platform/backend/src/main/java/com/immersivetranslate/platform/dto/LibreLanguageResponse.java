package com.immersivetranslate.platform.dto;

import java.util.List;

public record LibreLanguageResponse(
        String code,
        String name,
        List<String> targets
) {
}

