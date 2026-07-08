package com.immersivetranslate.platform.controller;

import com.immersivetranslate.platform.dto.LanguageResponse;
import com.immersivetranslate.platform.service.LanguageService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api")
public class LanguageController {

    private final LanguageService languageService;

    public LanguageController(LanguageService languageService) {
        this.languageService = languageService;
    }

    @GetMapping("/languages")
    public List<LanguageResponse> languages() {
        return languageService.getLanguages();
    }
}

