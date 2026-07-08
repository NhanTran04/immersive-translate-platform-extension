package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.config.TranslationProperties;
import com.immersivetranslate.platform.exception.TranslationProviderException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Component
public class TranslationProviderRouter {

    private final TranslationProperties properties;
    private final Map<String, TranslationProvider> providers;

    public TranslationProviderRouter(TranslationProperties properties, List<TranslationProvider> providers) {
        this.properties = properties;
        this.providers = providers.stream()
                .collect(Collectors.toMap(TranslationProvider::name, Function.identity()));
    }

    public TranslationProvider activeProvider() {
        String providerName = properties.getProvider().name().toLowerCase(Locale.ROOT);
        TranslationProvider provider = providers.get(providerName);
        if (provider == null) {
            throw new TranslationProviderException("Translation provider is not available: " + providerName, HttpStatus.INTERNAL_SERVER_ERROR);
        }
        return provider;
    }

    public List<TranslationProvider> providersInFallbackOrder() {
        TranslationProvider activeProvider = activeProvider();
        if (!properties.isFallbackToLibreTranslate()) {
            return List.of(activeProvider);
        }

        return providers.values().stream()
                .sorted((left, right) -> {
                    if (left.name().equals(activeProvider.name())) {
                        return -1;
                    }
                    if (right.name().equals(activeProvider.name())) {
                        return 1;
                    }
                    return left.name().compareTo(right.name());
                })
                .toList();
    }
}
