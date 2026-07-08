package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.config.TranslationProperties;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class TranslationProviderRouterTest {

    @Test
    void returnsOnlyActiveProviderWhenFallbackIsDisabled() {
        TranslationProvider gemini = provider("gemini");
        TranslationProvider libreTranslate = provider("libretranslate");
        TranslationProperties properties = new TranslationProperties();
        properties.setProvider(TranslationProperties.Provider.GEMINI);
        properties.setFallbackToLibreTranslate(false);

        TranslationProviderRouter router = new TranslationProviderRouter(properties, List.of(gemini, libreTranslate));

        assertThat(router.providersInFallbackOrder()).containsExactly(gemini);
    }

    @Test
    void returnsFallbackOrderWhenFallbackIsEnabled() {
        TranslationProvider gemini = provider("gemini");
        TranslationProvider libreTranslate = provider("libretranslate");
        TranslationProperties properties = new TranslationProperties();
        properties.setProvider(TranslationProperties.Provider.GEMINI);
        properties.setFallbackToLibreTranslate(true);

        TranslationProviderRouter router = new TranslationProviderRouter(properties, List.of(libreTranslate, gemini));

        assertThat(router.providersInFallbackOrder()).containsExactly(gemini, libreTranslate);
    }

    private TranslationProvider provider(String name) {
        TranslationProvider provider = mock(TranslationProvider.class);
        when(provider.name()).thenReturn(name);
        return provider;
    }
}
