const DEFAULT_SETTINGS = {
  enabled: true,
  source: "auto",
  target: "vi",
  backendUrl: "http://localhost:8080",
  subtitleEnabled: true,
  subtitleMode: "bilingual",
  subtitlePosition: "bottom",
  subtitleFontSize: 22,
  subtitleDelayMs: 0,
  subtitleOcrEnabled: true,
  glossary: ""
};

const FALLBACK_LANGUAGES = [
  { code: "en", name: "English" },
  { code: "vi", name: "Vietnamese" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "es", name: "Spanish" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "zh", name: "Chinese" }
];

const enabledInput = document.getElementById("enabledInput");
const sourceSelect = document.getElementById("sourceSelect");
const targetSelect = document.getElementById("targetSelect");
const backendUrlInput = document.getElementById("backendUrlInput");
const subtitleEnabledInput = document.getElementById("subtitleEnabledInput");
const subtitleModeSelect = document.getElementById("subtitleModeSelect");
const subtitlePositionSelect = document.getElementById("subtitlePositionSelect");
const subtitleFontSizeInput = document.getElementById("subtitleFontSizeInput");
const subtitleDelayInput = document.getElementById("subtitleDelayInput");
const subtitleOcrEnabledInput = document.getElementById("subtitleOcrEnabledInput");
const glossaryInput = document.getElementById("glossaryInput");
const manualTextInput = document.getElementById("manualTextInput");
const manualTranslateButton = document.getElementById("manualTranslateButton");
const manualTranslationOutput = document.getElementById("manualTranslationOutput");
const translatePageButton = document.getElementById("translatePageButton");
const preTranslateSubtitlesButton = document.getElementById("preTranslateSubtitlesButton");
const exportSubtitlesButton = document.getElementById("exportSubtitlesButton");
const clearButton = document.getElementById("clearButton");
const healthStatus = document.getElementById("healthStatus");
const message = document.getElementById("message");
const refreshDebugButton = document.getElementById("refreshDebugButton");
const debugList = document.getElementById("debugList");
let pageTranslationStatusTimer;

document.addEventListener("DOMContentLoaded", init);

async function init() {
  const settings = await getSettings();
  applySettings(settings);
  populateLanguages(FALLBACK_LANGUAGES, settings);
  await refreshBackendState();

  enabledInput.addEventListener("change", saveSettingsFromForm);
  sourceSelect.addEventListener("change", saveSettingsFromForm);
  targetSelect.addEventListener("change", saveSettingsFromForm);
  subtitleEnabledInput.addEventListener("change", saveSettingsFromForm);
  subtitleModeSelect.addEventListener("change", saveSettingsFromForm);
  subtitlePositionSelect.addEventListener("change", saveSettingsFromForm);
  subtitleFontSizeInput.addEventListener("change", saveSettingsFromForm);
  subtitleDelayInput.addEventListener("change", saveSettingsFromForm);
  subtitleOcrEnabledInput.addEventListener("change", saveSettingsFromForm);
  glossaryInput.addEventListener("change", saveSettingsFromForm);
  backendUrlInput.addEventListener("change", async () => {
    await saveSettingsFromForm();
    await refreshBackendState();
  });
  manualTranslateButton.addEventListener("click", translateManualText);
  translatePageButton.addEventListener("click", translateCurrentPage);
  preTranslateSubtitlesButton.addEventListener("click", preTranslateSubtitles);
  exportSubtitlesButton.addEventListener("click", exportSubtitles);
  clearButton.addEventListener("click", clearTranslations);
  refreshDebugButton.addEventListener("click", refreshSubtitleDebug);
  await refreshSubtitleDebug();
}

async function translateManualText() {
  const text = manualTextInput.value.trim();
  manualTranslationOutput.textContent = "";
  message.textContent = "";

  if (!text) {
    manualTranslationOutput.textContent = "Enter text to translate.";
    return;
  }

  const settings = await saveSettingsFromForm();
  if (!settings.enabled) {
    manualTranslationOutput.textContent = "Extension is disabled.";
    return;
  }

  manualTranslateButton.disabled = true;
  manualTranslateButton.textContent = "Translating...";

  try {
    const result = await sendRuntimeMessage({
      type: "TRANSLATE_TEXT",
      text,
      context: buildManualTranslationContext(settings.glossary),
      source: settings.source,
      target: settings.target,
      backendUrl: settings.backendUrl
    });
    manualTranslationOutput.textContent = result.translatedText || "";
  } catch (error) {
    manualTranslationOutput.textContent = error.message || "Unable to translate text.";
  } finally {
    manualTranslateButton.disabled = false;
    manualTranslateButton.textContent = "Translate text";
  }
}

function buildManualTranslationContext(glossary) {
  return [
    "Content type: manually entered popup text.",
    glossary ? `Glossary / required term mappings:\n${glossary}\nRespect the glossary when translating.` : ""
  ].filter(Boolean).join("\n").slice(0, 2000);
}

function getSettings() {
  return chrome.storage.sync.get(DEFAULT_SETTINGS);
}

async function saveSettingsFromForm() {
  const settings = readSettingsFromForm();
  await chrome.storage.sync.set(settings);
  refreshSubtitlesOnActiveTab();
  return settings;
}

function readSettingsFromForm() {
  return {
    enabled: enabledInput.checked,
    source: sourceSelect.value,
    target: targetSelect.value,
    backendUrl: trimTrailingSlash(backendUrlInput.value || DEFAULT_SETTINGS.backendUrl),
    subtitleEnabled: subtitleEnabledInput.checked,
    subtitleMode: subtitleModeSelect.value,
    subtitlePosition: subtitlePositionSelect.value,
    subtitleFontSize: clampNumber(Number(subtitleFontSizeInput.value), 14, 34, DEFAULT_SETTINGS.subtitleFontSize),
    subtitleDelayMs: clampNumber(Number(subtitleDelayInput.value), -10000, 10000, DEFAULT_SETTINGS.subtitleDelayMs),
    subtitleOcrEnabled: subtitleOcrEnabledInput.checked,
    glossary: glossaryInput.value.trim()
  };
}

function applySettings(settings) {
  enabledInput.checked = Boolean(settings.enabled);
  sourceSelect.value = settings.source || DEFAULT_SETTINGS.source;
  targetSelect.value = settings.target || DEFAULT_SETTINGS.target;
  backendUrlInput.value = settings.backendUrl || DEFAULT_SETTINGS.backendUrl;
  subtitleEnabledInput.checked = Boolean(settings.subtitleEnabled);
  subtitleModeSelect.value = settings.subtitleMode || DEFAULT_SETTINGS.subtitleMode;
  subtitlePositionSelect.value = settings.subtitlePosition || DEFAULT_SETTINGS.subtitlePosition;
  subtitleFontSizeInput.value = settings.subtitleFontSize || DEFAULT_SETTINGS.subtitleFontSize;
  subtitleDelayInput.value = Number.isFinite(settings.subtitleDelayMs) ? settings.subtitleDelayMs : DEFAULT_SETTINGS.subtitleDelayMs;
  subtitleOcrEnabledInput.checked = settings.subtitleOcrEnabled !== false;
  glossaryInput.value = settings.glossary || "";
}

async function refreshBackendState() {
  const settings = readSettingsFromForm();
  setHealth("checking", "Checking backend...");

  try {
    const health = await sendRuntimeMessage({ type: "HEALTH_CHECK", backendUrl: settings.backendUrl });
    setHealth("ok", `Backend ${health.status || "UP"}`);

    const languages = await sendRuntimeMessage({ type: "GET_LANGUAGES", backendUrl: settings.backendUrl });
    if (Array.isArray(languages) && languages.length > 0) {
      populateLanguages(languages, settings);
    }
  } catch (error) {
    setHealth("error", error.message || "Backend unavailable");
  }
}

function populateLanguages(languages, settings) {
  sourceSelect.innerHTML = '<option value="auto">Auto detect</option>';
  targetSelect.innerHTML = "";

  for (const language of languages) {
    const sourceOption = new Option(language.name || language.code, language.code);
    const targetOption = new Option(language.name || language.code, language.code);
    sourceSelect.add(sourceOption);
    targetSelect.add(targetOption);
  }

  sourceSelect.value = settings.source || DEFAULT_SETTINGS.source;
  targetSelect.value = settings.target || DEFAULT_SETTINGS.target;

  if (!targetSelect.value) {
    targetSelect.value = DEFAULT_SETTINGS.target;
  }
}

async function translateCurrentPage() {
  message.textContent = "";
  const settings = await saveSettingsFromForm();
  if (!settings.enabled) {
    message.textContent = "Extension is disabled.";
    return;
  }

  try {
    const response = await sendTabMessage({ type: "TRANSLATE_PAGE" });
    renderPageTranslationStatus(response.status || response);
    startPageTranslationStatusPolling();
  } catch (error) {
    message.textContent = error.message || "Unable to translate this page.";
  }
}

function startPageTranslationStatusPolling() {
  clearInterval(pageTranslationStatusTimer);
  pageTranslationStatusTimer = setInterval(async () => {
    try {
      const response = await sendTabMessage({ type: "GET_PAGE_TRANSLATION_STATUS" });
      const status = response.data || response;
      renderPageTranslationStatus(status);
      if (!status.running && status.state !== "running") {
        clearInterval(pageTranslationStatusTimer);
      }
    } catch (error) {
      clearInterval(pageTranslationStatusTimer);
      message.textContent = error.message || "Unable to read page translation status.";
    }
  }, 900);
}

function renderPageTranslationStatus(status) {
  if (!status) {
    message.textContent = "Page translation started.";
    return;
  }

  const total = status.total || 0;
  const processed = status.processed || 0;
  const translated = status.translated || 0;
  const failed = status.failed || 0;

  if (status.running || status.state === "running") {
    message.textContent = total > 0
      ? `Translating page ${processed}/${total}. Translated ${translated}, failed ${failed}.`
      : "Scanning page text...";
    return;
  }

  if (status.state === "done") {
    message.textContent = failed > 0
      ? `Translated ${translated}/${total} items. ${failed} failed.`
      : `Translated ${translated}/${total} items.`;
    return;
  }

  if (status.state === "cancelled") {
    message.textContent = "Page translation stopped.";
    return;
  }

  if (status.state === "error") {
    message.textContent = status.lastError || "Page translation failed.";
    return;
  }

  message.textContent = "Page translation started.";
}

async function clearTranslations() {
  try {
    clearInterval(pageTranslationStatusTimer);
    await sendTabMessage({ type: "CLEAR_TRANSLATIONS" });
    message.textContent = "Translations cleared.";
  } catch (error) {
    message.textContent = error.message || "Unable to clear this page.";
  }
}

async function exportSubtitles() {
  message.textContent = "";

  try {
    const response = await sendTabMessage({ type: "EXPORT_SUBTITLES" });
    if (!response?.data && !response?.content) {
      message.textContent = "No translated subtitles to export.";
      return;
    }

    const content = response.data?.content || response.content;
    const filename = response.data?.filename || response.filename || "translated-subtitles.srt";
    await downloadTextFile(filename, content);
    message.textContent = "Subtitle export created.";
  } catch (error) {
    message.textContent = error.message || "Unable to export subtitles.";
  }
}

async function preTranslateSubtitles() {
  message.textContent = "";

  try {
    const response = await sendTabMessage({ type: "PRETRANSLATE_SUBTITLES" });
    const data = response.data || response;
    message.textContent = data.started
      ? `Pre-translation started for ${data.total || 0} cues.`
      : data.message || "No subtitle file cues available.";
    await refreshSubtitleDebug();
  } catch (error) {
    message.textContent = error.message || "Unable to pre-translate subtitles.";
  }
}

async function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function refreshSubtitleDebug() {
  renderDebugStatus({ status: "Checking..." });

  try {
    const status = await sendTabMessage({ type: "GET_SUBTITLE_DEBUG_STATUS" });
    renderDebugStatus(status.data || status);
  } catch (error) {
    renderDebugStatus({
      status: "Unavailable",
      error: error.message || "No content script response."
    });
  }
}

function renderDebugStatus(status) {
  const rows = [
    ["Video", status.videoFound === undefined ? status.status || "Unknown" : status.videoFound ? `Found (${status.videoSize || "unknown size"})` : "Not found"],
    ["Source", formatDebugValue(status.source)],
    ["Sub file", status.subtitleFileUrl || (status.subtitleFileCandidates ? `${status.subtitleFileCandidates} candidate(s), no cues` : "None")],
    ["Cues", status.subtitleFileCueCount ? String(status.subtitleFileCueCount) : "0"],
    ["Exported", status.exportedCount ? String(status.exportedCount) : "0"],
    ["Pre-translate", status.preTranslateProgress || "Idle"],
    ["OCR", status.ocrCooldownSeconds > 0 ? `Cooldown ${status.ocrCooldownSeconds}s` : "Ready"],
    ["Last text", status.lastCueText || "None"],
    ["Error", status.lastError || status.error || "None"]
  ];

  debugList.innerHTML = rows.map(([label, value]) => `
    <div>
      <dt>${escapeHtml(label)}</dt>
      <dd>${escapeHtml(value)}</dd>
    </div>
  `).join("");
}

function formatDebugValue(value) {
  return value ? String(value).replace(/-/g, " ") : "Unknown";
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sendRuntimeMessage(payload) {
  return chrome.runtime.sendMessage(payload).then((response) => {
    if (!response?.ok) {
      throw new Error(response?.error || "Request failed");
    }
    return response.data;
  });
}

async function sendTabMessage(payload) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    throw new Error("No active tab.");
  }

  const response = await chrome.tabs.sendMessage(tab.id, payload);
  if (response?.error || response?.ok === false) {
    throw new Error(response.error || "Page request failed.");
  }
  return response;
}

function setHealth(state, text) {
  healthStatus.className = `status status--${state}`;
  healthStatus.textContent = text;
}

function trimTrailingSlash(value) {
  return value.replace(/\/+$/, "");
}

async function refreshSubtitlesOnActiveTab() {
  try {
    await sendTabMessage({ type: "REFRESH_SUBTITLES" });
  } catch {
    // Some pages cannot receive content-script messages, such as chrome:// pages.
  }
}

function clampNumber(value, min, max, fallback) {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}
