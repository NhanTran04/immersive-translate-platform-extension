package com.immersivetranslate.platform.service;

import org.springframework.stereotype.Component;

@Component
public class LibreTranslateTranslationProvider implements TranslationProvider {

    private final LibreTranslateClient libreTranslateClient;

    public LibreTranslateTranslationProvider(LibreTranslateClient libreTranslateClient) {
        this.libreTranslateClient = libreTranslateClient;
    }

    @Override
    public String name() {
        return "libretranslate";
    }

    @Override
    public String translate(String text, String source, String target, String context) {
        return libreTranslateClient.translate(text, source, target);
    }
}
