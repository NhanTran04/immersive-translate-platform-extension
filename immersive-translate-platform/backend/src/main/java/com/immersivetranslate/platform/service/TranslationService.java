package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.dto.TranslateRequest;
import com.immersivetranslate.platform.dto.TranslateResponse;
import com.immersivetranslate.platform.exception.LibreTranslateException;
import com.immersivetranslate.platform.exception.TranslationProviderException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@Service
public class TranslationService {

    private final TranslationProviderRouter providerRouter;
    private final ConcurrentMap<CacheKey, String> cache = new ConcurrentHashMap<>();

    public TranslationService(TranslationProviderRouter providerRouter) {
        this.providerRouter = providerRouter;
    }

    public TranslateResponse translate(TranslateRequest request) {
        String text = request.normalizedText();
        String source = request.normalizedSource();
        String target = request.normalizedTarget();
        String context = request.normalizedContext();
        List<TranslationProvider> providers = providerRouter.providersInFallbackOrder();
        RuntimeException lastException = null;
        RuntimeException fallbackReason = null;

        for (int index = 0; index < providers.size(); index += 1) {
            TranslationProvider provider = providers.get(index);
            CacheKey cacheKey = new CacheKey(provider.name(), text, source, target, context);
            String cached = cache.get(cacheKey);
            if (cached != null) {
                return new TranslateResponse(cached, source, target, true);
            }

            try {
                String translatedText = provider.translate(text, source, target, context);
                cache.put(cacheKey, translatedText);
                return new TranslateResponse(translatedText, source, target, false);
            } catch (LibreTranslateException | TranslationProviderException exception) {
                lastException = exception;
                if (!shouldFallback(provider, exception, index, providers)) {
                    throw unavailable(exception, fallbackReason);
                }
                fallbackReason = exception;
            }
        }

        throw unavailable(lastException, fallbackReason);
    }

    private boolean shouldFallback(
            TranslationProvider provider,
            RuntimeException exception,
            int index,
            List<TranslationProvider> providers
    ) {
        return index < providers.size() - 1
                && provider.name().equals("gemini")
                && exception instanceof TranslationProviderException translationProviderException
                && translationProviderException.getStatus() == HttpStatus.TOO_MANY_REQUESTS;
    }

    private TranslationProviderException unavailable(RuntimeException exception, RuntimeException fallbackReason) {
        if (fallbackReason != null && exception != null && exception != fallbackReason) {
            HttpStatus status = statusOf(exception);
            return new TranslationProviderException(
                    fallbackReason.getMessage() + " Fallback provider also failed: " + exception.getMessage(),
                    status
            );
        }
        if (exception instanceof TranslationProviderException translationProviderException) {
            return translationProviderException;
        }
        if (exception instanceof LibreTranslateException libreTranslateException) {
            return new TranslationProviderException(libreTranslateException.getMessage(), libreTranslateException.getStatus());
        }
        return new TranslationProviderException("No translation provider is available", HttpStatus.SERVICE_UNAVAILABLE);
    }

    private HttpStatus statusOf(RuntimeException exception) {
        if (exception instanceof TranslationProviderException translationProviderException) {
            return translationProviderException.getStatus();
        }
        if (exception instanceof LibreTranslateException libreTranslateException) {
            return libreTranslateException.getStatus();
        }
        return HttpStatus.SERVICE_UNAVAILABLE;
    }

    private record CacheKey(String provider, String text, String source, String target, String context) {
    }
}
