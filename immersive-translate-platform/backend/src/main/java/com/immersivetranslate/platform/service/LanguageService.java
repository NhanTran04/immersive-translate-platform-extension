package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.dto.LanguageResponse;
import com.immersivetranslate.platform.exception.LibreTranslateException;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

@Service
public class LanguageService {

    private static final Duration CACHE_TTL = Duration.ofMinutes(10);
    private static final List<LanguageResponse> FALLBACK_LANGUAGES = List.of(
            new LanguageResponse("en", "English"),
            new LanguageResponse("vi", "Vietnamese"),
            new LanguageResponse("fr", "French"),
            new LanguageResponse("de", "German"),
            new LanguageResponse("es", "Spanish"),
            new LanguageResponse("ja", "Japanese"),
            new LanguageResponse("ko", "Korean"),
            new LanguageResponse("zh", "Chinese")
    );

    private final LibreTranslateClient libreTranslateClient;
    private volatile List<LanguageResponse> cachedLanguages;
    private volatile Instant cachedAt;

    public LanguageService(LibreTranslateClient libreTranslateClient) {
        this.libreTranslateClient = libreTranslateClient;
    }

    public List<LanguageResponse> getLanguages() {
        if (cachedLanguages != null && cachedAt != null && cachedAt.plus(CACHE_TTL).isAfter(Instant.now())) {
            return cachedLanguages;
        }

        List<LanguageResponse> languages;
        try {
            languages = libreTranslateClient.getLanguages().stream()
                    .map(language -> new LanguageResponse(language.code(), language.name()))
                    .toList();
        } catch (LibreTranslateException exception) {
            languages = FALLBACK_LANGUAGES;
        }

        cachedLanguages = languages;
        cachedAt = Instant.now();
        return languages;
    }
}
