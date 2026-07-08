package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.dto.LibreLanguageResponse;
import com.immersivetranslate.platform.dto.LibreTranslateRequest;
import com.immersivetranslate.platform.dto.LibreTranslateResponse;
import com.immersivetranslate.platform.exception.LibreTranslateException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.util.List;

@Component
public class LibreTranslateClient {

    private final RestClient restClient;

    public LibreTranslateClient(@Qualifier("libreTranslateRestClient") RestClient libreTranslateRestClient) {
        this.restClient = libreTranslateRestClient;
    }

    public List<LibreLanguageResponse> getLanguages() {
        try {
            return restClient.get()
                    .uri("/languages")
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {
                    });
        } catch (ResourceAccessException exception) {
            throw new LibreTranslateException("LibreTranslate is unavailable or timed out", HttpStatus.GATEWAY_TIMEOUT);
        } catch (RestClientResponseException exception) {
            throw new LibreTranslateException("LibreTranslate returned " + exception.getStatusCode().value(), HttpStatus.BAD_GATEWAY);
        } catch (RestClientException exception) {
            throw new LibreTranslateException("Failed to call LibreTranslate", HttpStatus.BAD_GATEWAY);
        }
    }

    public String translate(String text, String source, String target) {
        try {
            LibreTranslateResponse response = restClient.post()
                    .uri("/translate")
                    .body(new LibreTranslateRequest(text, source, target, "text"))
                    .retrieve()
                    .body(LibreTranslateResponse.class);

            if (response == null || response.translatedText() == null) {
                throw new LibreTranslateException("LibreTranslate returned an empty response", HttpStatus.BAD_GATEWAY);
            }

            return response.translatedText();
        } catch (ResourceAccessException exception) {
            throw new LibreTranslateException("LibreTranslate is unavailable or timed out", HttpStatus.GATEWAY_TIMEOUT);
        } catch (RestClientResponseException exception) {
            throw new LibreTranslateException("LibreTranslate returned " + exception.getStatusCode().value(), HttpStatus.BAD_GATEWAY);
        } catch (RestClientException exception) {
            throw new LibreTranslateException("Failed to call LibreTranslate", HttpStatus.BAD_GATEWAY);
        }
    }
}
