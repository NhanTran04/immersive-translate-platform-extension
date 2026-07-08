package com.immersivetranslate.platform.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "speech")
public class SpeechProperties {

    private boolean whisperEnabled = false;
    private String whisperCommand = "whisper";
    private String model = "small";
    private String language = "auto";
    private Duration timeout = Duration.ofMinutes(3);

    public boolean isWhisperEnabled() {
        return whisperEnabled;
    }

    public void setWhisperEnabled(boolean whisperEnabled) {
        this.whisperEnabled = whisperEnabled;
    }

    public String getWhisperCommand() {
        return whisperCommand;
    }

    public void setWhisperCommand(String whisperCommand) {
        this.whisperCommand = whisperCommand;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }

    public String getLanguage() {
        return language;
    }

    public void setLanguage(String language) {
        this.language = language;
    }

    public Duration getTimeout() {
        return timeout;
    }

    public void setTimeout(Duration timeout) {
        this.timeout = timeout;
    }
}
