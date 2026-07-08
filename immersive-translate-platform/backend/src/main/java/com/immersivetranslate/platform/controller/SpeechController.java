package com.immersivetranslate.platform.controller;

import com.immersivetranslate.platform.dto.SpeechTranscribeRequest;
import com.immersivetranslate.platform.dto.SpeechTranscribeResponse;
import com.immersivetranslate.platform.service.WhisperSpeechService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/speech")
public class SpeechController {

    private final WhisperSpeechService whisperSpeechService;

    public SpeechController(WhisperSpeechService whisperSpeechService) {
        this.whisperSpeechService = whisperSpeechService;
    }

    @PostMapping("/transcribe")
    public SpeechTranscribeResponse transcribe(@Valid @RequestBody SpeechTranscribeRequest request) {
        String text = whisperSpeechService.transcribe(request.audioDataUrl(), request.normalizedLanguage());
        return new SpeechTranscribeResponse(text, !text.isBlank(), "whisper");
    }
}
