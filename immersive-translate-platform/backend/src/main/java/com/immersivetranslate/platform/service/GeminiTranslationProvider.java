package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.config.GeminiProperties;
import com.immersivetranslate.platform.dto.GeminiContent;
import com.immersivetranslate.platform.dto.GeminiGenerationConfig;
import com.immersivetranslate.platform.dto.GeminiPart;
import com.immersivetranslate.platform.dto.GeminiRequest;
import com.immersivetranslate.platform.dto.GeminiResponse;
import com.immersivetranslate.platform.exception.TranslationProviderException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.util.Base64;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
public class GeminiTranslationProvider implements TranslationProvider {

    private final RestClient restClient;
    private final GeminiProperties properties;

    public GeminiTranslationProvider(@Qualifier("geminiRestClient") RestClient restClient, GeminiProperties properties) {
        this.restClient = restClient;
        this.properties = properties;
    }

    @Override
    public String name() {
        return "gemini";
    }

    @Override
    public String translate(String text, String source, String target, String context) {
        if (properties.getApiKey() == null || properties.getApiKey().isBlank()) {
            throw new TranslationProviderException("Gemini API key is not configured", HttpStatus.INTERNAL_SERVER_ERROR);
        }

        try {
            GeminiResponse response = restClient.post()
                    .uri(uriBuilder -> uriBuilder
                            .path("/v1beta/models/{model}:generateContent")
                            .queryParam("key", properties.getApiKey())
                            .build(properties.getModel()))
                    .body(buildRequest(text, source, target, context))
                    .retrieve()
                    .body(GeminiResponse.class);

            String translatedText = extractText(response);
            if (translatedText == null || translatedText.isBlank()) {
                throw new TranslationProviderException("Gemini returned an empty response", HttpStatus.BAD_GATEWAY);
            }
            return translatedText.trim();
        } catch (ResourceAccessException exception) {
            throw new TranslationProviderException("Gemini is unavailable or timed out", HttpStatus.GATEWAY_TIMEOUT);
        } catch (RestClientResponseException exception) {
            if (exception.getStatusCode().value() == 429) {
                throw new TranslationProviderException("Gemini quota or rate limit was exceeded. Please retry later or configure another Gemini API key.", HttpStatus.TOO_MANY_REQUESTS);
            }
            throw new TranslationProviderException("Gemini returned " + exception.getStatusCode().value(), HttpStatus.BAD_GATEWAY);
        } catch (RestClientException exception) {
            throw new TranslationProviderException("Failed to call Gemini", HttpStatus.BAD_GATEWAY);
        }
    }

    public SubtitleOcrResult translateSubtitleImage(String imageDataUrl, String source, String target, String context) {
        if (properties.getApiKey() == null || properties.getApiKey().isBlank()) {
            throw new TranslationProviderException("Gemini API key is not configured", HttpStatus.INTERNAL_SERVER_ERROR);
        }

        ImagePayload image = parseImageDataUrl(imageDataUrl);

        try {
            GeminiResponse response = restClient.post()
                    .uri(uriBuilder -> uriBuilder
                            .path("/v1beta/models/{model}:generateContent")
                            .queryParam("key", properties.getApiKey())
                            .build(properties.getModel()))
                    .body(buildSubtitleOcrRequest(image, source, target, context))
                    .retrieve()
                    .body(GeminiResponse.class);

            String text = extractText(response);
            if (text == null || text.isBlank()) {
                return new SubtitleOcrResult("", "", false);
            }
            return parseSubtitleOcrResult(text);
        } catch (ResourceAccessException exception) {
            throw new TranslationProviderException("Gemini is unavailable or timed out", HttpStatus.GATEWAY_TIMEOUT);
        } catch (RestClientResponseException exception) {
            if (exception.getStatusCode().value() == 429) {
                throw new TranslationProviderException("Gemini quota or rate limit was exceeded. Please retry later or configure another Gemini API key.", HttpStatus.TOO_MANY_REQUESTS);
            }
            throw new TranslationProviderException("Gemini returned " + exception.getStatusCode().value(), HttpStatus.BAD_GATEWAY);
        } catch (RestClientException exception) {
            throw new TranslationProviderException("Failed to call Gemini", HttpStatus.BAD_GATEWAY);
        }
    }

    private GeminiRequest buildRequest(String text, String source, String target, String context) {
        String prompt = """
                You are a senior professional translator and localization editor.
                Translate the user's text into natural, fluent, idiomatic language.

                Source language: %s
                Target language: %s

                Context:
                %s

                Rules:
                - Return only the final translated text.
                - Translate meaning, not word-by-word.
                - Keep the tone, register, intent, and domain terminology.
                - Preserve names, brand names, code identifiers, URLs, numbers, and markdown/simple formatting.
                - If the text is UI copy, make it concise and natural.
                - If the text is technical content, keep technical terms precise.
                - If the source is ambiguous, choose the most likely meaning from context.
                - Do not add explanations.

                Text to translate:
                %s
                """.formatted(source, target, context == null || context.isBlank() ? "No extra context provided." : context, text);

        return new GeminiRequest(
                List.of(new GeminiContent(List.of(new GeminiPart(prompt)))),
                new GeminiGenerationConfig(0.2)
        );
    }

    private GeminiRequest buildSubtitleOcrRequest(ImagePayload image, String source, String target, String context) {
        String prompt = """
                You read burned-in movie subtitles from a video frame and translate them.

                Source language: %s
                Target language: %s

                Context:
                %s

                Rules:
                - The image is already cropped to the subtitle area of the video.
                - Read subtitle/dialogue text even if it is small, blurry, white with a dark outline, or near the bottom edge.
                - Ignore logos, player controls, timestamps, watermarks, and UI text.
                - If there is no readable subtitle text, return exactly: {"detected":false,"originalText":"","translatedText":""}
                - If subtitle text is present, return only compact JSON with keys detected, originalText, translatedText.
                - Translate naturally for subtitles. Keep it concise.
                """.formatted(source, target, context == null || context.isBlank() ? "No extra context provided." : context);

        return new GeminiRequest(
                List.of(new GeminiContent(List.of(
                        new GeminiPart(prompt),
                        GeminiPart.inlineImage(image.mimeType(), image.base64Data())
                ))),
                new GeminiGenerationConfig(0.1)
        );
    }

    private ImagePayload parseImageDataUrl(String value) {
        if (value == null || !value.startsWith("data:image/")) {
            throw new TranslationProviderException("Invalid subtitle image payload", HttpStatus.BAD_REQUEST);
        }

        int commaIndex = value.indexOf(',');
        if (commaIndex < 0) {
            throw new TranslationProviderException("Invalid subtitle image payload", HttpStatus.BAD_REQUEST);
        }

        String metadata = value.substring(5, commaIndex);
        String base64Data = value.substring(commaIndex + 1);
        String mimeType = metadata.replace(";base64", "");

        try {
            Base64.getDecoder().decode(base64Data);
        } catch (IllegalArgumentException exception) {
            throw new TranslationProviderException("Invalid subtitle image data", HttpStatus.BAD_REQUEST);
        }

        return new ImagePayload(mimeType, base64Data);
    }

    private SubtitleOcrResult parseSubtitleOcrResult(String value) {
        String cleaned = value.trim()
                .replaceFirst("^```(?:json)?\\s*", "")
                .replaceFirst("\\s*```$", "")
                .trim();

        boolean detected = cleaned.contains("\"detected\":true") || cleaned.contains("\"detected\": true");
        String originalText = unescapeJsonField(extractJsonField(cleaned, "originalText"));
        String translatedText = unescapeJsonField(extractJsonField(cleaned, "translatedText"));

        if (!detected || originalText.isBlank()) {
            return new SubtitleOcrResult("", "", false);
        }

        return new SubtitleOcrResult(originalText.trim(), translatedText.trim(), true);
    }

    private String extractJsonField(String json, String fieldName) {
        Matcher matcher = Pattern.compile("\"" + Pattern.quote(fieldName) + "\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"").matcher(json);
        return matcher.find() ? matcher.group(1) : "";
    }

    private String unescapeJsonField(String value) {
        return value
                .replace("\\n", "\n")
                .replace("\\\"", "\"")
                .replace("\\\\", "\\");
    }

    private String extractText(GeminiResponse response) {
        if (response == null || response.candidates() == null || response.candidates().isEmpty()) {
            return null;
        }

        GeminiContent content = response.candidates().getFirst().content();
        if (content == null || content.parts() == null || content.parts().isEmpty()) {
            return null;
        }

        return content.parts().stream()
                .map(GeminiPart::text)
                .filter(part -> part != null && !part.isBlank())
                .findFirst()
                .orElse(null);
    }

    private record ImagePayload(String mimeType, String base64Data) {
    }

    public record SubtitleOcrResult(String originalText, String translatedText, boolean detected) {
    }
}
