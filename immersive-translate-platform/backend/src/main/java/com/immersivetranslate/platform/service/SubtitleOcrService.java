package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.dto.SubtitleOcrRequest;
import com.immersivetranslate.platform.dto.SubtitleOcrResponse;
import com.immersivetranslate.platform.dto.TranslateRequest;
import com.immersivetranslate.platform.dto.TranslateResponse;
import com.immersivetranslate.platform.exception.TranslationProviderException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class SubtitleOcrService {

    private final GeminiTranslationProvider geminiTranslationProvider;
    private final TesseractOcrService tesseractOcrService;
    private final TranslationService translationService;

    public SubtitleOcrService(
            GeminiTranslationProvider geminiTranslationProvider,
            TesseractOcrService tesseractOcrService,
            TranslationService translationService
    ) {
        this.geminiTranslationProvider = geminiTranslationProvider;
        this.tesseractOcrService = tesseractOcrService;
        this.translationService = translationService;
    }

    public SubtitleOcrResponse readAndTranslate(SubtitleOcrRequest request) {
        TranslationProviderException geminiException = null;
        boolean geminiCompletedWithoutDetection = false;

        try {
            GeminiTranslationProvider.SubtitleOcrResult result = geminiTranslationProvider.translateSubtitleImage(
                    request.imageDataUrl(),
                    request.normalizedSource(),
                    request.normalizedTarget(),
                    request.normalizedContext()
            );

            if (result.detected()) {
                return new SubtitleOcrResponse(result.originalText(), result.translatedText(), true, "gemini");
            }
            geminiCompletedWithoutDetection = true;
        } catch (TranslationProviderException exception) {
            geminiException = exception;
        }

        if (!tesseractOcrService.isEnabled()) {
            if (geminiException != null) {
                throw geminiException;
            }
            return new SubtitleOcrResponse("", "", false, "gemini");
        }

        String originalText;
        try {
            originalText = tesseractOcrService.readText(request.imageDataUrl());
        } catch (TranslationProviderException tesseractException) {
            if (geminiCompletedWithoutDetection) {
                return new SubtitleOcrResponse("", "", false, "gemini");
            }
            if (geminiException != null) {
                throw combineOcrExceptions(geminiException, tesseractException);
            }
            throw tesseractException;
        }

        if (originalText.isBlank()) {
            return new SubtitleOcrResponse("", "", false, "tesseract");
        }

        TranslateResponse translation = translationService.translate(new TranslateRequest(
                originalText,
                request.normalizedSource(),
                request.normalizedTarget(),
                request.normalizedContext()
        ));

        return new SubtitleOcrResponse(originalText, translation.translatedText(), true, "tesseract");
    }

    private TranslationProviderException combineOcrExceptions(
            TranslationProviderException geminiException,
            TranslationProviderException tesseractException
    ) {
        HttpStatus status = geminiException.getStatus().is5xxServerError()
                ? geminiException.getStatus()
                : tesseractException.getStatus();
        String message = "OCR failed. Gemini: %s; Tesseract: %s"
                .formatted(geminiException.getMessage(), tesseractException.getMessage());
        if (geminiException.getStatus() == HttpStatus.TOO_MANY_REQUESTS) {
            message += ". LibreTranslate can translate subtitle text after OCR, but it cannot read text from subtitle images.";
        }
        return new TranslationProviderException(message, status);
    }
}
