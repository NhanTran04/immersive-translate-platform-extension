package com.immersivetranslate.platform.exception;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.List;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleValidation(MethodArgumentNotValidException exception, HttpServletRequest request) {
        List<String> details = exception.getBindingResult().getFieldErrors().stream()
                .map(error -> error.getField() + ": " + error.getDefaultMessage())
                .toList();
        return ResponseEntity.badRequest()
                .body(ApiError.of("Invalid request", HttpStatus.BAD_REQUEST.value(), request.getRequestURI(), details));
    }

    @ExceptionHandler(LibreTranslateException.class)
    public ResponseEntity<ApiError> handleLibreTranslate(LibreTranslateException exception, HttpServletRequest request) {
        HttpStatus status = exception.getStatus();
        return ResponseEntity.status(status)
                .body(ApiError.of(exception.getMessage(), status.value(), request.getRequestURI(), List.of()));
    }

    @ExceptionHandler(TranslationProviderException.class)
    public ResponseEntity<ApiError> handleTranslationProvider(TranslationProviderException exception, HttpServletRequest request) {
        HttpStatus status = exception.getStatus();
        return ResponseEntity.status(status)
                .body(ApiError.of(exception.getMessage(), status.value(), request.getRequestURI(), List.of()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> handleUnexpected(Exception exception, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ApiError.of("Unexpected server error", HttpStatus.INTERNAL_SERVER_ERROR.value(), request.getRequestURI(), List.of()));
    }
}
