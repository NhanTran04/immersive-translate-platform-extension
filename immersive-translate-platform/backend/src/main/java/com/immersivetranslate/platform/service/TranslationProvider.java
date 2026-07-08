package com.immersivetranslate.platform.service;

public interface TranslationProvider {

    String name();

    String translate(String text, String source, String target, String context);
}
