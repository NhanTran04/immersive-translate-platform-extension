package com.immersivetranslate.platform.exception;

import org.springframework.http.HttpStatus;

public class TranslationProviderException extends RuntimeException {

    private final HttpStatus status;

    public TranslationProviderException(String message, HttpStatus status) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}

