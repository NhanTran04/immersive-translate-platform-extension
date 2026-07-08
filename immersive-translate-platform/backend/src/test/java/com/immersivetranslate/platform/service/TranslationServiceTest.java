package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.dto.TranslateRequest;
import com.immersivetranslate.platform.dto.TranslateResponse;
import com.immersivetranslate.platform.exception.LibreTranslateException;
import com.immersivetranslate.platform.exception.TranslationProviderException;
import org.springframework.http.HttpStatus;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class TranslationServiceTest {

    @Test
    void translatesAndCachesResult() {
        TranslationProvider provider = mock(TranslationProvider.class);
        when(provider.name()).thenReturn("test");
        when(provider.translate("Hello", "auto", "vi", "")).thenReturn("Xin chao");
        TranslationProviderRouter router = mock(TranslationProviderRouter.class);
        when(router.providersInFallbackOrder()).thenReturn(List.of(provider));

        TranslationService service = new TranslationService(router);

        TranslateResponse first = service.translate(new TranslateRequest(" Hello ", null, "vi", null));
        TranslateResponse second = service.translate(new TranslateRequest("Hello", "auto", "vi", null));

        assertThat(first.translatedText()).isEqualTo("Xin chao");
        assertThat(first.cached()).isFalse();
        assertThat(second.translatedText()).isEqualTo("Xin chao");
        assertThat(second.cached()).isTrue();
        verify(provider, times(1)).translate("Hello", "auto", "vi", "");
    }

    @Test
    void usesDifferentCacheEntriesForDifferentTargets() {
        TranslationProvider provider = mock(TranslationProvider.class);
        when(provider.name()).thenReturn("test");
        when(provider.translate("Hello", "auto", "vi", "")).thenReturn("Xin chao");
        when(provider.translate("Hello", "auto", "fr", "")).thenReturn("Bonjour");
        TranslationProviderRouter router = mock(TranslationProviderRouter.class);
        when(router.providersInFallbackOrder()).thenReturn(List.of(provider));

        TranslationService service = new TranslationService(router);

        TranslateResponse vi = service.translate(new TranslateRequest("Hello", "auto", "vi", null));
        TranslateResponse fr = service.translate(new TranslateRequest("Hello", "auto", "fr", null));

        assertThat(vi.translatedText()).isEqualTo("Xin chao");
        assertThat(fr.translatedText()).isEqualTo("Bonjour");
        verify(provider).translate("Hello", "auto", "vi", "");
        verify(provider).translate("Hello", "auto", "fr", "");
    }

    @Test
    void fallsBackToSecondProviderWhenRouterAllowsFallbackAndGeminiQuotaIsExceeded() {
        TranslationProvider gemini = mock(TranslationProvider.class);
        when(gemini.name()).thenReturn("gemini");
        when(gemini.translate("Hello", "auto", "vi", ""))
                .thenThrow(new TranslationProviderException("Gemini quota or rate limit was exceeded", HttpStatus.TOO_MANY_REQUESTS));
        TranslationProvider libreTranslate = mock(TranslationProvider.class);
        when(libreTranslate.name()).thenReturn("libretranslate");
        when(libreTranslate.translate("Hello", "auto", "vi", "")).thenReturn("Xin chao");
        TranslationProviderRouter router = mock(TranslationProviderRouter.class);
        when(router.providersInFallbackOrder()).thenReturn(List.of(gemini, libreTranslate));

        TranslationService service = new TranslationService(router);

        TranslateResponse response = service.translate(new TranslateRequest("Hello", "auto", "vi", null));

        assertThat(response.translatedText()).isEqualTo("Xin chao");
        assertThat(response.cached()).isFalse();
        verify(gemini).translate("Hello", "auto", "vi", "");
        verify(libreTranslate).translate("Hello", "auto", "vi", "");
    }

    @Test
    void reportsFallbackFailureWhenGeminiQuotaIsExceededAndLibreTranslateIsUnavailable() {
        TranslationProvider gemini = mock(TranslationProvider.class);
        when(gemini.name()).thenReturn("gemini");
        when(gemini.translate("Hello", "auto", "vi", ""))
                .thenThrow(new TranslationProviderException("Gemini quota or rate limit was exceeded", HttpStatus.TOO_MANY_REQUESTS));
        TranslationProvider libreTranslate = mock(TranslationProvider.class);
        when(libreTranslate.name()).thenReturn("libretranslate");
        when(libreTranslate.translate("Hello", "auto", "vi", ""))
                .thenThrow(new LibreTranslateException("LibreTranslate is unavailable or timed out", HttpStatus.GATEWAY_TIMEOUT));
        TranslationProviderRouter router = mock(TranslationProviderRouter.class);
        when(router.providersInFallbackOrder()).thenReturn(List.of(gemini, libreTranslate));

        TranslationService service = new TranslationService(router);

        assertThatThrownBy(() -> service.translate(new TranslateRequest("Hello", "auto", "vi", null)))
                .isInstanceOf(TranslationProviderException.class)
                .hasMessageContaining("Gemini quota or rate limit was exceeded")
                .hasMessageContaining("Fallback provider also failed")
                .hasMessageContaining("LibreTranslate is unavailable or timed out");
        verify(gemini).translate("Hello", "auto", "vi", "");
        verify(libreTranslate).translate("Hello", "auto", "vi", "");
    }

    @Test
    void doesNotFallbackWhenRouterReturnsOnlyActiveProvider() {
        TranslationProvider gemini = mock(TranslationProvider.class);
        when(gemini.name()).thenReturn("gemini");
        when(gemini.translate("Hello", "auto", "vi", ""))
                .thenThrow(new TranslationProviderException("Gemini quota or rate limit was exceeded", HttpStatus.TOO_MANY_REQUESTS));
        TranslationProviderRouter router = mock(TranslationProviderRouter.class);
        when(router.providersInFallbackOrder()).thenReturn(List.of(gemini));

        TranslationService service = new TranslationService(router);

        assertThatThrownBy(() -> service.translate(new TranslateRequest("Hello", "auto", "vi", null)))
                .isInstanceOf(TranslationProviderException.class)
                .hasMessageContaining("Gemini quota or rate limit was exceeded");
        verify(gemini).translate("Hello", "auto", "vi", "");
    }

    @Test
    void doesNotFallbackWhenGeminiFailsForNonQuotaReason() {
        TranslationProvider gemini = mock(TranslationProvider.class);
        when(gemini.name()).thenReturn("gemini");
        when(gemini.translate("Hello", "auto", "vi", ""))
                .thenThrow(new TranslationProviderException("Gemini API key is not configured", HttpStatus.INTERNAL_SERVER_ERROR));
        TranslationProvider libreTranslate = mock(TranslationProvider.class);
        when(libreTranslate.name()).thenReturn("libretranslate");
        TranslationProviderRouter router = mock(TranslationProviderRouter.class);
        when(router.providersInFallbackOrder()).thenReturn(List.of(gemini, libreTranslate));

        TranslationService service = new TranslationService(router);

        assertThatThrownBy(() -> service.translate(new TranslateRequest("Hello", "auto", "vi", null)))
                .isInstanceOf(TranslationProviderException.class)
                .hasMessageContaining("Gemini API key is not configured");
        verify(gemini).translate("Hello", "auto", "vi", "");
        verify(libreTranslate, never()).translate("Hello", "auto", "vi", "");
    }
}
