package com.immersivetranslate.platform.controller;

import com.immersivetranslate.platform.config.GeminiProperties;
import com.immersivetranslate.platform.config.LibreTranslateProperties;
import com.immersivetranslate.platform.config.TranslationProperties;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class HealthController {

    private final TranslationProperties translationProperties;
    private final GeminiProperties geminiProperties;
    private final LibreTranslateProperties libreTranslateProperties;

    public HealthController(
            TranslationProperties translationProperties,
            GeminiProperties geminiProperties,
            LibreTranslateProperties libreTranslateProperties
    ) {
        this.translationProperties = translationProperties;
        this.geminiProperties = geminiProperties;
        this.libreTranslateProperties = libreTranslateProperties;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of(
                "status", "UP",
                "service", "immersive-translate-backend",
                "translationProvider", translationProperties.getProvider().name().toLowerCase(),
                "fallbackToLibreTranslate", translationProperties.isFallbackToLibreTranslate(),
                "geminiModel", geminiProperties.getModel(),
                "geminiApiKeyConfigured", geminiProperties.getApiKey() != null && !geminiProperties.getApiKey().isBlank(),
                "libreTranslateBaseUrl", libreTranslateProperties.getBaseUrl(),
                "timestamp", Instant.now().toString()
        );
    }
}
