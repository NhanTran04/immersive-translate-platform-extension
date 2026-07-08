package com.immersivetranslate.platform.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "translation")
public class TranslationProperties {

    private Provider provider = Provider.GEMINI;
    private boolean fallbackToLibreTranslate = false;

    public Provider getProvider() {
        return provider;
    }

    public void setProvider(Provider provider) {
        this.provider = provider;
    }

    public boolean isFallbackToLibreTranslate() {
        return fallbackToLibreTranslate;
    }

    public void setFallbackToLibreTranslate(boolean fallbackToLibreTranslate) {
        this.fallbackToLibreTranslate = fallbackToLibreTranslate;
    }

    public enum Provider {
        LIBRETRANSLATE,
        GEMINI
    }
}
