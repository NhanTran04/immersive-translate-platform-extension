package com.immersivetranslate.platform.exception;

import org.springframework.http.HttpStatus;

public class LibreTranslateException extends RuntimeException {

    private final HttpStatus status;

    public LibreTranslateException(String message, HttpStatus status) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}

