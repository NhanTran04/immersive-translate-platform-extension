package com.immersivetranslate.platform.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "ocr")
public class OcrProperties {

    private boolean tesseractEnabled = true;
    private String tesseractCommand = "tesseract";
    private String tesseractLanguages = "vie+eng";
    private Duration timeout = Duration.ofSeconds(12);

    public boolean isTesseractEnabled() {
        return tesseractEnabled;
    }

    public void setTesseractEnabled(boolean tesseractEnabled) {
        this.tesseractEnabled = tesseractEnabled;
    }

    public String getTesseractCommand() {
        return tesseractCommand;
    }

    public void setTesseractCommand(String tesseractCommand) {
        this.tesseractCommand = tesseractCommand;
    }

    public String getTesseractLanguages() {
        return tesseractLanguages;
    }

    public void setTesseractLanguages(String tesseractLanguages) {
        this.tesseractLanguages = tesseractLanguages;
    }

    public Duration getTimeout() {
        return timeout;
    }

    public void setTimeout(Duration timeout) {
        this.timeout = timeout;
    }
}
