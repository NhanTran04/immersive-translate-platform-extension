package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.config.OcrProperties;
import com.immersivetranslate.platform.exception.TranslationProviderException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Service
public class TesseractOcrService {

    private final OcrProperties properties;

    public TesseractOcrService(OcrProperties properties) {
        this.properties = properties;
    }

    public boolean isEnabled() {
        return properties.isTesseractEnabled();
    }

    public String readText(String imageDataUrl) {
        if (!properties.isTesseractEnabled()) {
            throw new TranslationProviderException("Tesseract OCR is disabled", HttpStatus.SERVICE_UNAVAILABLE);
        }

        ImagePayload image = parseImageDataUrl(imageDataUrl);
        Path imagePath = null;

        try {
            imagePath = Files.createTempFile("immersive-subtitle-", image.extension());
            Files.write(imagePath, image.bytes());

            Process process = new ProcessBuilder(List.of(
                    properties.getTesseractCommand(),
                    imagePath.toString(),
                    "stdout",
                    "-l",
                    properties.getTesseractLanguages(),
                    "--psm",
                    "6"
            ))
                    .redirectErrorStream(true)
                    .start();

            boolean finished = process.waitFor(properties.getTimeout().toMillis(), TimeUnit.MILLISECONDS);
            String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();

            if (!finished) {
                process.destroyForcibly();
                throw new TranslationProviderException("Tesseract OCR timed out", HttpStatus.GATEWAY_TIMEOUT);
            }

            if (process.exitValue() != 0) {
                throw new TranslationProviderException(output.isBlank() ? "Tesseract OCR failed" : output, HttpStatus.BAD_GATEWAY);
            }

            return cleanOcrText(output);
        } catch (IOException exception) {
            throw new TranslationProviderException("Tesseract OCR is not available", HttpStatus.SERVICE_UNAVAILABLE);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new TranslationProviderException("Tesseract OCR was interrupted", HttpStatus.BAD_GATEWAY);
        } finally {
            if (imagePath != null) {
                try {
                    Files.deleteIfExists(imagePath);
                } catch (IOException ignored) {
                }
            }
        }
    }

    private ImagePayload parseImageDataUrl(String value) {
        if (value == null || !value.startsWith("data:image/")) {
            throw new TranslationProviderException("Invalid OCR image payload", HttpStatus.BAD_REQUEST);
        }

        int commaIndex = value.indexOf(',');
        if (commaIndex < 0) {
            throw new TranslationProviderException("Invalid OCR image payload", HttpStatus.BAD_REQUEST);
        }

        String metadata = value.substring(5, commaIndex);
        String base64Data = value.substring(commaIndex + 1);
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(base64Data);
        } catch (IllegalArgumentException exception) {
            throw new TranslationProviderException("Invalid OCR image data", HttpStatus.BAD_REQUEST);
        }

        String extension = metadata.contains("png") ? ".png" : ".jpg";
        return new ImagePayload(bytes, extension);
    }

    private String cleanOcrText(String value) {
        return value
                .replaceAll("(?m)^\\s*[|_~`'.,-]+\\s*$", "")
                .replaceAll("\\s+", " ")
                .trim();
    }

    private record ImagePayload(byte[] bytes, String extension) {
    }
}
