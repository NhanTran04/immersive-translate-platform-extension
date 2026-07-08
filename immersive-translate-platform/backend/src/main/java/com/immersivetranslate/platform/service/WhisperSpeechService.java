package com.immersivetranslate.platform.service;

import com.immersivetranslate.platform.config.SpeechProperties;
import com.immersivetranslate.platform.exception.TranslationProviderException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Service
public class WhisperSpeechService {

    private final SpeechProperties properties;

    public WhisperSpeechService(SpeechProperties properties) {
        this.properties = properties;
    }

    public String transcribe(String audioDataUrl, String language) {
        if (!properties.isWhisperEnabled()) {
            throw new TranslationProviderException("Whisper speech-to-text is disabled", HttpStatus.SERVICE_UNAVAILABLE);
        }

        AudioPayload audio = parseAudioDataUrl(audioDataUrl);
        Path audioPath = null;
        Path outputDirectory = null;

        try {
            audioPath = Files.createTempFile("immersive-audio-", audio.extension());
            outputDirectory = Files.createTempDirectory("immersive-whisper-");
            Files.write(audioPath, audio.bytes());

            List<String> command = new ArrayList<>();
            command.add(properties.getWhisperCommand());
            command.add(audioPath.toString());
            command.add("--model");
            command.add(properties.getModel());
            command.add("--output_format");
            command.add("txt");
            command.add("--output_dir");
            command.add(outputDirectory.toString());
            String effectiveLanguage = language == null || language.isBlank() || "auto".equalsIgnoreCase(language)
                    ? properties.getLanguage()
                    : language;
            if (effectiveLanguage != null && !effectiveLanguage.isBlank() && !"auto".equalsIgnoreCase(effectiveLanguage)) {
                command.add("--language");
                command.add(effectiveLanguage);
            }

            Process process = new ProcessBuilder(command)
                    .redirectErrorStream(true)
                    .start();

            boolean finished = process.waitFor(properties.getTimeout().toMillis(), TimeUnit.MILLISECONDS);
            String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();

            if (!finished) {
                process.destroyForcibly();
                throw new TranslationProviderException("Whisper speech-to-text timed out", HttpStatus.GATEWAY_TIMEOUT);
            }
            if (process.exitValue() != 0) {
                throw new TranslationProviderException(output.isBlank() ? "Whisper speech-to-text failed" : output, HttpStatus.BAD_GATEWAY);
            }

            return Files.walk(outputDirectory)
                    .filter(path -> path.getFileName().toString().endsWith(".txt"))
                    .findFirst()
                    .map(path -> {
                        try {
                            return Files.readString(path).trim();
                        } catch (IOException exception) {
                            return "";
                        }
                    })
                    .orElse("");
        } catch (IOException exception) {
            throw new TranslationProviderException("Whisper speech-to-text is not available", HttpStatus.SERVICE_UNAVAILABLE);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new TranslationProviderException("Whisper speech-to-text was interrupted", HttpStatus.BAD_GATEWAY);
        } finally {
            deleteQuietly(audioPath);
            if (outputDirectory != null) {
                try {
                    Files.walk(outputDirectory)
                            .sorted((a, b) -> b.compareTo(a))
                            .forEach(this::deleteQuietly);
                } catch (IOException ignored) {
                }
            }
        }
    }

    private AudioPayload parseAudioDataUrl(String value) {
        if (value == null || !value.startsWith("data:audio/")) {
            throw new TranslationProviderException("Invalid audio payload", HttpStatus.BAD_REQUEST);
        }

        int commaIndex = value.indexOf(',');
        if (commaIndex < 0) {
            throw new TranslationProviderException("Invalid audio payload", HttpStatus.BAD_REQUEST);
        }

        String metadata = value.substring(5, commaIndex);
        String base64Data = value.substring(commaIndex + 1);
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(base64Data);
        } catch (IllegalArgumentException exception) {
            throw new TranslationProviderException("Invalid audio data", HttpStatus.BAD_REQUEST);
        }

        String extension = metadata.contains("mpeg") || metadata.contains("mp3") ? ".mp3" : ".wav";
        return new AudioPayload(bytes, extension);
    }

    private void deleteQuietly(Path path) {
        if (path == null) {
            return;
        }
        try {
            Files.deleteIfExists(path);
        } catch (IOException ignored) {
        }
    }

    private record AudioPayload(byte[] bytes, String extension) {
    }
}
