package com.immersivetranslate.platform.controller;

import com.immersivetranslate.platform.dto.SubtitleOcrRequest;
import com.immersivetranslate.platform.dto.SubtitleOcrResponse;
import com.immersivetranslate.platform.service.SubtitleOcrService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/subtitles")
public class SubtitleOcrController {

    private final SubtitleOcrService subtitleOcrService;

    public SubtitleOcrController(SubtitleOcrService subtitleOcrService) {
        this.subtitleOcrService = subtitleOcrService;
    }

    @PostMapping("/ocr")
    public SubtitleOcrResponse readAndTranslate(@Valid @RequestBody SubtitleOcrRequest request) {
        return subtitleOcrService.readAndTranslate(request);
    }
}
