package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.dto.SubtitleOcrRequest;
import com.immersivetranslate.platform.dto.SubtitleOcrResponse;
import com.immersivetranslate.platform.dto.TranslateRequest;
import com.immersivetranslate.platform.dto.TranslateResponse;
import com.immersivetranslate.platform.exception.TranslationProviderException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SubtitleOcrServiceTest {

    private static final SubtitleOcrRequest REQUEST = new SubtitleOcrRequest(
            "data:image/jpeg;base64,abc",
            "auto",
            "vi",
            ""
    );

    @Test
    void returnsNoDetectionWhenGeminiSeesNoSubtitleAndTesseractIsUnavailable() {
        GeminiTranslationProvider gemini = mock(GeminiTranslationProvider.class);
        when(gemini.translateSubtitleImage("data:image/jpeg;base64,abc", "auto", "vi", ""))
                .thenReturn(new GeminiTranslationProvider.SubtitleOcrResult("", "", false));
        TesseractOcrService tesseract = mock(TesseractOcrService.class);
        when(tesseract.isEnabled()).thenReturn(true);
        when(tesseract.readText("data:image/jpeg;base64,abc"))
                .thenThrow(new TranslationProviderException("Tesseract OCR is not available", HttpStatus.SERVICE_UNAVAILABLE));

        SubtitleOcrService service = new SubtitleOcrService(gemini, tesseract, mock(TranslationService.class));

        SubtitleOcrResponse response = service.readAndTranslate(REQUEST);

        assertThat(response.detected()).isFalse();
        assertThat(response.provider()).isEqualTo("gemini");
    }

    @Test
    void reportsBothProvidersWhenGeminiFailsAndTesseractIsUnavailable() {
        GeminiTranslationProvider gemini = mock(GeminiTranslationProvider.class);
        when(gemini.translateSubtitleImage("data:image/jpeg;base64,abc", "auto", "vi", ""))
                .thenThrow(new TranslationProviderException("Gemini returned 429", HttpStatus.TOO_MANY_REQUESTS));
        TesseractOcrService tesseract = mock(TesseractOcrService.class);
        when(tesseract.isEnabled()).thenReturn(true);
        when(tesseract.readText("data:image/jpeg;base64,abc"))
                .thenThrow(new TranslationProviderException("Tesseract OCR is not available", HttpStatus.SERVICE_UNAVAILABLE));

        SubtitleOcrService service = new SubtitleOcrService(gemini, tesseract, mock(TranslationService.class));

        assertThatThrownBy(() -> service.readAndTranslate(REQUEST))
                .isInstanceOf(TranslationProviderException.class)
                .hasMessageContaining("Gemini returned 429")
                .hasMessageContaining("Tesseract OCR is not available")
                .hasMessageContaining("LibreTranslate can translate subtitle text after OCR");
    }

    @Test
    void translatesTesseractTextThroughTranslationServiceWhenGeminiOcrFails() {
        GeminiTranslationProvider gemini = mock(GeminiTranslationProvider.class);
        when(gemini.translateSubtitleImage("data:image/jpeg;base64,abc", "auto", "vi", ""))
                .thenThrow(new TranslationProviderException("Gemini returned 429", HttpStatus.TOO_MANY_REQUESTS));
        TesseractOcrService tesseract = mock(TesseractOcrService.class);
        when(tesseract.isEnabled()).thenReturn(true);
        when(tesseract.readText("data:image/jpeg;base64,abc")).thenReturn("Hello world");
        TranslationService translationService = mock(TranslationService.class);
        when(translationService.translate(new TranslateRequest("Hello world", "auto", "vi", "")))
                .thenReturn(new TranslateResponse("Xin chao", "auto", "vi", false));

        SubtitleOcrService service = new SubtitleOcrService(gemini, tesseract, translationService);

        SubtitleOcrResponse response = service.readAndTranslate(REQUEST);

        assertThat(response.detected()).isTrue();
        assertThat(response.provider()).isEqualTo("tesseract");
        assertThat(response.originalText()).isEqualTo("Hello world");
        assertThat(response.translatedText()).isEqualTo("Xin chao");
        verify(translationService).translate(new TranslateRequest("Hello world", "auto", "vi", ""));
    }
}
