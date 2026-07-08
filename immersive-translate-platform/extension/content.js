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

const READABLE_SELECTOR = "p, li, h1, h2, h3, blockquote";
const SKIP_SELECTOR = "script, style, code, pre, input, textarea, svg, canvas, .itp-translation, .itp-tooltip, .itp-translate-button, .itp-subtitle-toggle, .itp-subtitle-overlay, .itp-toast";
const ATTRIBUTE_SKIP_SELECTOR = "script, style, code, pre, svg, canvas, .itp-translation, .itp-tooltip, .itp-translate-button, .itp-subtitle-toggle, .itp-subtitle-overlay, .itp-toast";
const PAGE_TRANSLATION_ATTRIBUTE_NAMES = ["placeholder", "title", "aria-label", "alt"];
const PAGE_TRANSLATION_VALUE_INPUT_TYPES = new Set(["button", "submit", "reset"]);
const PAGE_TRANSLATION_DELAY_MS = 90;
const PAGE_TRANSLATION_MAX_CONSECUTIVE_FAILURES = 6;
const SUBTITLE_SELECTOR = [
  ".vjs-text-track-display",
  ".jw-text-track-display",
  ".jw-captions",
  ".jw-captions-window",
  ".jw-captions-text",
  ".jw-text-track-container",
  ".jw-text-track-cue",
  ".jw-text-track-cue span",
  ".plyr__captions",
  ".mejs__captions-layer",
  ".ytp-caption-window-container",
  ".caption-window",
  ".subtitle",
  ".subtitles",
  "[class*='subtitle']",
  "[class*='caption']"
].join(",");
const YOUTUBE_CAPTION_TEXT_SELECTOR = ".ytp-caption-segment";
const GENERIC_SUBTITLE_TEXT_SELECTOR = "div, span, p";
const SUBTITLE_FILE_URL_PATTERN = /\.(vtt|srt|ass)(?:[?#]|$)/i;
const PLAYLIST_URL_PATTERN = /\.m3u8(?:[?#]|$)/i;
const YOUTUBE_TIMEDTEXT_URL_PATTERN = /(?:youtube\.com|youtube-nocookie\.com)\/api\/timedtext/i;
const SUBTITLE_FILE_DISCOVERY_RETRY_MS = 30000;
const SUBTITLE_FRAME_RECT_REQUEST = "ITP_SUBTITLE_FRAME_RECT_REQUEST";
const SUBTITLE_FRAME_RECT_RESPONSE = "ITP_SUBTITLE_FRAME_RECT_RESPONSE";
const SUBTITLE_CONTROL_SELECTOR = [
  "button",
  "a",
  "input",
  "select",
  "textarea",
  "[role='button']",
  "[role='slider']",
  "[data-itp-subtitle-control]",
  ".itp-subtitle-toggle",
  ".itp-subtitle-overlay",
  ".controls",
  ".control",
  ".player-control",
  ".vjs-control-bar",
  ".jw-controlbar",
  ".plyr__controls",
  ".mejs__controls",
  ".ytp-chrome-bottom",
  ".ytp-chrome-controls",
  ".ytp-progress-bar-container",
  ".ytp-time-display",
  ".ytp-button",
  ".ytp-menuitem",
  ".ytp-popup",
  ".ytp-settings-menu"
].join(",");

let translateButton;
let tooltip;
let toast;
let subtitleOverlay;
let subtitleToggleButton;
let subtitleVideo;
let subtitleObserver;
let subtitleVideoObserver;
let subtitleVideoRefreshTimer;
let subtitlePollTimer;
let subtitleTextTrackCleanup = [];
let subtitleFileCues = [];
let subtitleFileLoadPromise = null;
let subtitleFileSourceUrl = "";
let subtitleFileLastCueId = "";
let subtitleFileTranslatedCache = new Map();
let subtitleFileDiscoveryKey = "";
let subtitleFileDiscoveryRetryAt = 0;
let exportedSubtitleRecords = [];
let subtitlePreTranslateRunning = false;
let lastSubtitleText = "";
let lastRenderedSubtitleText = "";
let lastSubtitleSourceAt = 0;
let subtitleNoSourceShown = false;
let subtitleDiagnosticActive = false;
let subtitleOcrRunning = false;
let lastSubtitleOcrAt = 0;
let subtitleOcrCooldownUntil = 0;
let lastOcrSubtitleText = "";
let lastYouTubeCaptionEnableAt = 0;
let subtitleDebugStatus = {
  videoFound: false,
  videoSize: "",
  subtitleEnabled: false,
  source: "idle",
  subtitleFileUrl: "",
  subtitleFileCandidates: 0,
  subtitleFileCueCount: 0,
  lastCueText: "",
  lastError: "",
  exportedCount: 0,
  preTranslateProgress: "",
  ocrCooldownUntil: 0,
  updatedAt: Date.now()
};
let activeSubtitleRequestId = 0;
let currentRange;
let selectionTimer;
let pageTranslationRunning = false;
let pageTranslationRecords = [];
let pageTranslationRunId = 0;
let pageTranslationStatus = createPageTranslationStatus();
let pointerStart;
let suppressNextSelectionButton = false;

document.addEventListener("mouseup", scheduleSelectionButton);
document.addEventListener("keyup", scheduleSelectionButton);
document.addEventListener("keydown", handleKeyboardShortcuts);
document.addEventListener("scroll", hideSelectionButton, true);
document.addEventListener("click", handleTranslationPanelClick);
document.addEventListener("pointerdown", handleOutsidePointerDown, true);
document.addEventListener("pointerup", handleOutsidePointerUp, true);
document.addEventListener("selectionchange", handleSelectionChange);
document.addEventListener("fullscreenchange", refreshSubtitleUiPosition);
window.addEventListener("resize", refreshSubtitleUiPosition);
window.addEventListener("scroll", refreshSubtitleUiPosition, true);
window.addEventListener("message", handleSubtitleFrameRectMessage);

initMovieSubtitles();
startVideoAvailabilityObserver();

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync") {
    return;
  }

  if (Object.keys(changes).some((key) => key.startsWith("subtitle") || key === "enabled")) {
    initMovieSubtitles();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "TRANSLATE_PAGE") {
    startPageTranslation().then(sendResponse).catch((error) => sendResponse({ error: error.message }));
    return true;
  }

  if (message.type === "GET_PAGE_TRANSLATION_STATUS") {
    sendResponse({ ok: true, data: getPageTranslationStatus() });
    return true;
  }

  if (message.type === "CLEAR_TRANSLATIONS") {
    clearTranslations();
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "REFRESH_SUBTITLES") {
    initMovieSubtitles().then(sendResponse).catch((error) => sendResponse({ error: error.message }));
    return true;
  }

  if (message.type === "GET_SUBTITLE_DEBUG_STATUS") {
    sendResponse({ ok: true, data: getSubtitleDebugStatus() });
    return false;
  }

  if (message.type === "EXPORT_SUBTITLES") {
    sendResponse({ ok: true, data: exportTranslatedSubtitles() });
    return false;
  }

  if (message.type === "PRETRANSLATE_SUBTITLES") {
    preTranslateSubtitleFile().then((data) => sendResponse({ ok: true, data })).catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});

function scheduleSelectionButton() {
  if (suppressNextSelectionButton) {
    suppressNextSelectionButton = false;
    hideSelectionButton();
    return;
  }

  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(showSelectionButton, 140);
}

async function showSelectionButton() {
  const settings = await getSettings();
  if (!settings.enabled) {
    hideSelectionButton();
    return;
  }

  const selection = window.getSelection();
  const text = selection?.toString().trim();
  if (!selection || selection.rangeCount === 0 || !text) {
    hideSelectionButton();
    return;
  }

  const range = selection.getRangeAt(0).cloneRange();
  const rect = range.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) {
    hideSelectionButton();
    return;
  }

  currentRange = range;
  translateButton = ensureTranslateButton();
  translateButton.style.left = `${Math.max(8, rect.left + window.scrollX)}px`;
  translateButton.style.top = `${Math.max(8, rect.bottom + window.scrollY + 8)}px`;
  translateButton.hidden = false;
}

function ensureTranslateButton() {
  if (translateButton) {
    return translateButton;
  }

  const button = document.createElement("button");
  button.type = "button";
  button.className = "itp-translate-button";
  button.setAttribute("aria-label", "Translate selected text");
  button.innerHTML = `
    <span class="itp-translate-button__icon">T</span>
    <span class="itp-translate-button__label">Translate</span>
  `;
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", translateSelection);
  document.documentElement.appendChild(button);
  return button;
}

function hideSelectionButton() {
  if (translateButton) {
    translateButton.hidden = true;
  }
}

function handleOutsidePointerDown(event) {
  if (event.target.closest(".itp-translate-button, .itp-tooltip, .itp-translation")) {
    pointerStart = null;
    return;
  }

  pointerStart = {
    x: event.clientX,
    y: event.clientY
  };
  hideSelectionButton();
  if (tooltip) {
    tooltip.hidden = true;
  }
}

function handleOutsidePointerUp(event) {
  if (event.target.closest(".itp-translate-button, .itp-tooltip, .itp-translation")) {
    pointerStart = null;
    return;
  }

  if (!pointerStart) {
    return;
  }

  const distance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  pointerStart = null;

  if (distance < 6) {
    suppressNextSelectionButton = true;
    hideSelectionButton();
    currentRange = null;
  }
}

function handleSelectionChange() {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.toString().trim()) {
    hideSelectionButton();
  }
}

async function handleKeyboardShortcuts(event) {
  if (event.target?.closest?.("input, textarea, select, [contenteditable='true']")) {
    return;
  }

  if (!event.altKey || !event.shiftKey) {
    return;
  }

  const settings = await getSettings();
  if (event.code === "KeyS") {
    event.preventDefault();
    await chrome.storage.sync.set({ subtitleEnabled: !settings.subtitleEnabled });
    initMovieSubtitles();
  } else if (event.code === "Equal" || event.code === "NumpadAdd") {
    event.preventDefault();
    await chrome.storage.sync.set({ subtitleFontSize: Math.min(34, (settings.subtitleFontSize || DEFAULT_SETTINGS.subtitleFontSize) + 1) });
    renderCurrentSubtitleAgain();
  } else if (event.code === "Minus" || event.code === "NumpadSubtract") {
    event.preventDefault();
    await chrome.storage.sync.set({ subtitleFontSize: Math.max(14, (settings.subtitleFontSize || DEFAULT_SETTINGS.subtitleFontSize) - 1) });
    renderCurrentSubtitleAgain();
  } else if (event.code === "BracketRight") {
    event.preventDefault();
    await chrome.storage.sync.set({ subtitleDelayMs: Math.min(10000, (settings.subtitleDelayMs || 0) + 500) });
  } else if (event.code === "BracketLeft") {
    event.preventDefault();
    await chrome.storage.sync.set({ subtitleDelayMs: Math.max(-10000, (settings.subtitleDelayMs || 0) - 500) });
  }
}

function renderCurrentSubtitleAgain() {
  lastRenderedSubtitleText = "";
  const video = findBestVideo();
  if (video) {
    pollSubtitleSources(video);
  }
}

async function translateSelection() {
  const selection = window.getSelection();
  const text = selection?.toString().trim();
  if (!text || !currentRange) {
    return;
  }

  hideSelectionButton();
  const rect = currentRange.getBoundingClientRect();
  showTooltip(rect, "loading", "Translating...");

  try {
    const result = await requestTranslation(text);
    showTooltip(rect, "success", result.translatedText);
  } catch (error) {
    showTooltip(rect, "error", error.message || "Translation failed.");
  }
}

function showTooltip(rect, state, text) {
  tooltip = ensureTooltip();
  tooltip.className = `itp-tooltip itp-tooltip--${state}`;
  positionFloatingElement(tooltip, rect);

  const body = tooltip.querySelector(".itp-tooltip__body");
  const status = tooltip.querySelector(".itp-tooltip__status");
  const copyButton = tooltip.querySelector("[data-action='copy']");
  const retryButton = tooltip.querySelector("[data-action='retry']");
  status.textContent = state === "loading" ? "Translating" : state === "error" ? "Request failed" : "Translated";
  body.innerHTML = "";
  body.textContent = text;
  copyButton.hidden = state !== "success";
  retryButton.hidden = state !== "error";
  copyButton.dataset.copyText = state === "success" ? text : "";
  tooltip.hidden = false;
}

function ensureTooltip() {
  if (tooltip) {
    return tooltip;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "itp-tooltip";
  wrapper.hidden = true;
  wrapper.innerHTML = `
    <div class="itp-tooltip__header">
      <div class="itp-tooltip__brand">
        <span class="itp-tooltip__mark">T</span>
        <span class="itp-tooltip__status">Translated</span>
      </div>
      <div class="itp-tooltip__actions">
        <button type="button" data-action="copy" aria-label="Copy translation" title="Copy">
          <span aria-hidden="true">Copy</span>
        </button>
        <button type="button" data-action="retry" aria-label="Retry translation" title="Retry" hidden>
          <span aria-hidden="true">Retry</span>
        </button>
        <button type="button" data-action="close" aria-label="Close translation" title="Close">
          <span aria-hidden="true">Close</span>
        </button>
      </div>
    </div>
    <div class="itp-tooltip__body"></div>
  `;
  wrapper.addEventListener("mousedown", (event) => event.preventDefault());
  wrapper.querySelector("[data-action='copy']").addEventListener("click", async (event) => {
    const value = event.currentTarget.dataset.copyText || "";
    await navigator.clipboard.writeText(value);
    showToast("Copied translation");
  });
  wrapper.querySelector("[data-action='retry']").addEventListener("click", () => {
    translateSelection();
  });
  wrapper.querySelector("[data-action='close']").addEventListener("click", () => {
    wrapper.hidden = true;
  });
  document.documentElement.appendChild(wrapper);
  return wrapper;
}

async function startPageTranslation() {
  const settings = await getSettings();
  if (!settings.enabled) {
    return { ok: false, error: "Extension is disabled." };
  }

  if (pageTranslationRunning) {
    return { ok: true, running: true, status: getPageTranslationStatus() };
  }

  const runId = pageTranslationRunId + 1;
  pageTranslationRunId = runId;
  translatePage(runId).catch((error) => {
    updatePageTranslationStatus({
      state: "error",
      lastError: error.message || "Page translation failed.",
      finishedAt: Date.now()
    });
    showToast(error.message || "Page translation failed.");
  });

  return { ok: true, started: true, status: getPageTranslationStatus() };
}

async function translatePage(runId) {
  pageTranslationRunning = true;
  const targets = collectPageTranslationTargets();
  updatePageTranslationStatus({
    state: "running",
    runId,
    total: targets.length,
    processed: 0,
    translated: 0,
    failed: 0,
    lastError: "",
    startedAt: Date.now(),
    finishedAt: 0
  });

  if (targets.length === 0) {
    pageTranslationRunning = false;
    updatePageTranslationStatus({
      state: "done",
      finishedAt: Date.now()
    });
    showToast("No readable text found");
    return { ok: true, count: 0 };
  }

  try {
    let translatedCount = 0;
    let failedCount = 0;
    let consecutiveFailures = 0;
    showToast(`Translating page 0/${targets.length}`);

    for (const target of targets) {
      if (runId !== pageTranslationRunId) {
        updatePageTranslationStatus({
          state: "cancelled",
          finishedAt: Date.now()
        });
        return { ok: true, count: translatedCount, total: targets.length, failed: failedCount, cancelled: true };
      }

      try {
        const result = await requestTranslation(target.text, target.contextElement);
        if (applyPageTranslationTarget(target, result.translatedText)) {
          translatedCount += 1;
        }
        consecutiveFailures = 0;
      } catch (error) {
        failedCount += 1;
        consecutiveFailures += 1;
        updatePageTranslationStatus({
          lastError: error.message || "Translation failed."
        });
      }

      const processed = translatedCount + failedCount;
      updatePageTranslationStatus({
        processed,
        translated: translatedCount,
        failed: failedCount
      });

      if (processed % 5 === 0 || processed === targets.length) {
        showToast(`Translating page ${processed}/${targets.length}`);
      }
      if (consecutiveFailures >= PAGE_TRANSLATION_MAX_CONSECUTIVE_FAILURES) {
        const lastError = pageTranslationStatus.lastError || "Translation provider is unavailable.";
        updatePageTranslationStatus({
          state: "error",
          processed,
          translated: translatedCount,
          failed: failedCount,
          lastError,
          finishedAt: Date.now()
        });
        showToast(lastError);
        return { ok: false, count: translatedCount, total: targets.length, failed: failedCount, error: lastError };
      }
      await delay(PAGE_TRANSLATION_DELAY_MS);
    }

    updatePageTranslationStatus({
      state: "done",
      processed: targets.length,
      translated: translatedCount,
      failed: failedCount,
      finishedAt: Date.now()
    });
    showToast(`Translated ${translatedCount} item${translatedCount === 1 ? "" : "s"}`);
    return { ok: true, count: translatedCount, total: targets.length, failed: failedCount };
  } finally {
    pageTranslationRunning = false;
  }
}

function createPageTranslationStatus() {
  return {
    state: "idle",
    runId: 0,
    total: 0,
    processed: 0,
    translated: 0,
    failed: 0,
    lastError: "",
    startedAt: 0,
    finishedAt: 0
  };
}

function updatePageTranslationStatus(patch) {
  pageTranslationStatus = {
    ...pageTranslationStatus,
    ...patch,
    running: patch.state ? patch.state === "running" : pageTranslationRunning,
    updatedAt: Date.now()
  };
}

function getPageTranslationStatus() {
  return {
    ...pageTranslationStatus,
    running: pageTranslationRunning
  };
}

function collectPageTranslationTargets() {
  const targets = [];
  for (const root of collectPageTranslationRoots()) {
    collectTextNodeTargets(root, targets);
    collectAttributeTargets(root, targets);
    collectInputValueTargets(root, targets);
  }

  return targets;
}

function collectPageTranslationRoots() {
  const roots = [];
  const visited = new Set();

  function visitRoot(root) {
    if (!root || visited.has(root)) {
      return;
    }
    visited.add(root);
    roots.push(root);

    const scope = root.querySelectorAll ? root : root.ownerDocument;
    if (!scope?.querySelectorAll) {
      return;
    }

    scope.querySelectorAll("*").forEach((element) => {
      if (element.shadowRoot) {
        visitRoot(element.shadowRoot);
      }
    });
  }

  visitRoot(document.body || document.documentElement);
  return roots;
}

function collectTextNodeTargets(root, targets) {
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (!isTranslatableTextNode(node)) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = normalizePageText(node.nodeValue);
    if (!text) {
      continue;
    }
    targets.push({
      type: "text",
      node,
      text,
      contextElement: node.parentElement
    });
  }
}

function collectAttributeTargets(root, targets) {
  root.querySelectorAll(PAGE_TRANSLATION_ATTRIBUTE_NAMES.map((name) => `[${name}]`).join(",")).forEach((element) => {
    if (!isElementEligibleForAttributeTranslation(element)) {
      return;
    }

    for (const attributeName of PAGE_TRANSLATION_ATTRIBUTE_NAMES) {
      const text = normalizePageText(element.getAttribute(attributeName));
      if (!text) {
        continue;
      }
      targets.push({
        type: "attribute",
        element,
        attributeName,
        text,
        contextElement: element
      });
    }
  });
}

function collectInputValueTargets(root, targets) {
  root.querySelectorAll("input").forEach((element) => {
    const inputType = (element.type || "text").toLowerCase();
    if (!PAGE_TRANSLATION_VALUE_INPUT_TYPES.has(inputType) || !isElementEligibleForAttributeTranslation(element)) {
      return;
    }

    const text = normalizePageText(element.value);
    if (!text) {
      return;
    }

    targets.push({
      type: "property",
      element,
      propertyName: "value",
      text,
      contextElement: element
    });
  });
}

function isTranslatableTextNode(node) {
  const text = normalizePageText(node.nodeValue);
  if (!text || text.length < 2) {
    return false;
  }

  const parent = node.parentElement;
  if (!parent || !isElementEligibleForPageTranslation(parent)) {
    return false;
  }

  if (parent.dataset.itpTranslated === "true") {
    return false;
  }

  const style = window.getComputedStyle(parent);
  if (
    style.display === "none"
    || style.visibility === "hidden"
    || style.opacity === "0"
    || parent.getAttribute("aria-hidden") === "true"
  ) {
    return false;
  }

  const rect = parent.getBoundingClientRect();
  if ((rect.width === 0 || rect.height === 0) && !isMetadataElement(parent)) {
    return false;
  }

  return hasHumanReadableText(text);
}

function isElementEligibleForPageTranslation(element) {
  if (!element || element.closest(SKIP_SELECTOR)) {
    return false;
  }
  if (element.isContentEditable) {
    return false;
  }
  if (element.dataset.itpTranslated === "true") {
    return false;
  }
  return true;
}

function isElementEligibleForAttributeTranslation(element) {
  if (!element || element.closest(ATTRIBUTE_SKIP_SELECTOR)) {
    return false;
  }
  if (element.dataset.itpTranslated === "true") {
    return false;
  }
  return true;
}

function isMetadataElement(element) {
  return ["TITLE", "META"].includes(element.tagName);
}

function normalizePageText(value) {
  return (value || "").replace(/\s+/g, " ").trim();
}

function hasHumanReadableText(text) {
  if (/^[\d\s.,:;!?()[\]{}'"|/\\\-+*=<>%#$@~^_]+$/.test(text)) {
    return false;
  }
  if (/^https?:\/\//i.test(text) || /^[\w.-]+@[\w.-]+\.\w+$/i.test(text)) {
    return false;
  }
  return /[\p{L}]/u.test(text);
}

function applyPageTranslationTarget(target, translatedText) {
  const value = (translatedText || "").trim();
  if (!value || value === target.text) {
    return false;
  }

  if (target.type === "text") {
    const node = target.node;
    if (!node?.parentElement || normalizePageText(node.nodeValue) !== target.text) {
      return false;
    }

    pageTranslationRecords.push({
      type: "text",
      node,
      originalValue: node.nodeValue,
      element: node.parentElement
    });
    node.nodeValue = preserveEdgeWhitespace(node.nodeValue, value);
    node.parentElement.dataset.itpTranslated = "true";
    return true;
  }

  if (target.type === "attribute") {
    const element = target.element;
    if (!element || normalizePageText(element.getAttribute(target.attributeName)) !== target.text) {
      return false;
    }

    pageTranslationRecords.push({
      type: "attribute",
      element,
      attributeName: target.attributeName,
      originalValue: element.getAttribute(target.attributeName)
    });
    element.setAttribute(target.attributeName, value);
    element.dataset.itpTranslated = "true";
    return true;
  }

  if (target.type === "property") {
    const element = target.element;
    if (!element || normalizePageText(element[target.propertyName]) !== target.text) {
      return false;
    }

    pageTranslationRecords.push({
      type: "property",
      element,
      propertyName: target.propertyName,
      originalValue: element[target.propertyName]
    });
    element[target.propertyName] = value;
    element.dataset.itpTranslated = "true";
    return true;
  }

  return false;
}

function preserveEdgeWhitespace(originalValue, translatedValue) {
  const leading = originalValue.match(/^\s*/)?.[0] || "";
  const trailing = originalValue.match(/\s*$/)?.[0] || "";
  return `${leading}${translatedValue}${trailing}`;
}

function collectReadableElements() {
  return Array.from(document.querySelectorAll(READABLE_SELECTOR))
    .filter((element) => {
      if (element.closest(SKIP_SELECTOR)) {
        return false;
      }
      if (element.dataset.itpTranslated) {
        return false;
      }
      if (element.nextElementSibling?.classList.contains("itp-translation")) {
        return false;
      }
      const text = element.innerText?.trim();
      return Boolean(text && text.length > 1);
    });
}

function insertTranslation(element, translatedText) {
  if (!translatedText || element.nextElementSibling?.classList.contains("itp-translation")) {
    return;
  }

  const translation = document.createElement("div");
  translation.className = "itp-translation";
  translation.dir = "auto";
  translation.innerHTML = `
    <div class="itp-translation__header">
      <div class="itp-translation__meta">
        <span class="itp-translation__mark">T</span>
        <span class="itp-translation__label">Translation</span>
      </div>
      <div class="itp-translation__actions">
        <button type="button" data-itp-action="copy" aria-label="Copy translation" title="Copy">
          <span aria-hidden="true">Copy</span>
        </button>
        <button type="button" data-itp-action="close" aria-label="Close translation" title="Close">
          <span aria-hidden="true">Close</span>
        </button>
      </div>
    </div>
    <div class="itp-translation__body"></div>
  `;
  translation.querySelector(".itp-translation__body").textContent = translatedText;
  element.insertAdjacentElement("afterend", translation);
}

async function handleTranslationPanelClick(event) {
  const actionButton = event.target.closest("[data-itp-action]");
  if (!actionButton) {
    return;
  }

  const panel = actionButton.closest(".itp-translation");
  if (!panel) {
    return;
  }

  const action = actionButton.dataset.itpAction;
  if (action === "close") {
    const original = panel.previousElementSibling;
    panel.remove();
    if (original?.dataset?.itpTranslated) {
      delete original.dataset.itpTranslated;
    }
    return;
  }

  if (action === "copy") {
    const text = panel.querySelector(".itp-translation__body")?.textContent || "";
    await navigator.clipboard.writeText(text);
    showToast("Copied translation");
  }
}

function clearTranslations() {
  pageTranslationRunId += 1;
  pageTranslationRunning = false;
  document.querySelectorAll(".itp-translation").forEach((element) => element.remove());
  restorePageTranslationRecords();
  document.querySelectorAll("[data-itp-translated]").forEach((element) => {
    delete element.dataset.itpTranslated;
  });
  if (tooltip) {
    tooltip.hidden = true;
  }
  hideSelectionButton();
  updatePageTranslationStatus({
    state: "idle",
    runId: pageTranslationRunId,
    total: 0,
    processed: 0,
    translated: 0,
    failed: 0,
    lastError: "",
    finishedAt: Date.now()
  });
  showToast("Translations cleared");
}

function restorePageTranslationRecords() {
  for (let index = pageTranslationRecords.length - 1; index >= 0; index -= 1) {
    const record = pageTranslationRecords[index];
    if (record.type === "text" && record.node) {
      record.node.nodeValue = record.originalValue;
    } else if (record.type === "attribute" && record.element) {
      if (record.originalValue == null) {
        record.element.removeAttribute(record.attributeName);
      } else {
        record.element.setAttribute(record.attributeName, record.originalValue);
      }
    } else if (record.type === "property" && record.element) {
      record.element[record.propertyName] = record.originalValue;
    }
  }
  pageTranslationRecords = [];
}

async function requestTranslation(text, element) {
  const settings = await getSettings();
  return chrome.runtime.sendMessage({
    type: "TRANSLATE_TEXT",
    text,
    context: appendGlossaryToContext(buildTranslationContext(element), settings.glossary),
    source: settings.source,
    target: settings.target,
    backendUrl: settings.backendUrl
  }).then((response) => {
    if (!response?.ok) {
      throw new Error(response?.error || "Translation failed.");
    }
    return response.data;
  });
}

async function initMovieSubtitles() {
  const settings = await getSettings();
  stopMovieSubtitleObservers();
  subtitleDebugStatus.subtitleEnabled = Boolean(settings.subtitleEnabled);

  if (!settings.enabled) {
    updateSubtitleDebugStatus({ videoFound: false, source: "disabled", lastError: "" });
    removeSubtitleToggle();
    removeSubtitleOverlay();
    return { ok: true, enabled: false };
  }

  const video = findBestVideo();
  if (!video) {
    updateSubtitleDebugStatus({ videoFound: false, videoSize: "", source: "no-video", lastError: "No video found." });
    removeSubtitleToggle();
    subtitleVideo = null;
    subtitlePollTimer = setTimeout(initMovieSubtitles, 1200);
    return { ok: false, error: "No video found." };
  }
  subtitleVideo = video;
  updateSubtitleDebugStatus({
    videoFound: true,
    videoSize: `${Math.round(video.clientWidth)} x ${Math.round(video.clientHeight)}`,
    source: settings.subtitleEnabled ? "detecting" : "off",
    lastError: ""
  });

  ensureSubtitleToggle(video, settings);
  if (!settings.subtitleEnabled) {
    removeSubtitleOverlay();
    subtitlePollTimer = setTimeout(initMovieSubtitles, 1800);
    return { ok: true, enabled: false, video: true };
  }

  ensureSubtitleOverlay(video);
  positionSubtitleUi(video);
  discoverSubtitleFile(video);
  attachTextTrackListeners(video);
  startSubtitleDomObserver(video);
  subtitlePollTimer = setInterval(() => pollSubtitleSources(video), 500);
  pollSubtitleSources(video);
  return { ok: true, enabled: true };
}

function stopMovieSubtitleObservers() {
  if (subtitleObserver) {
    subtitleObserver.disconnect();
    subtitleObserver = null;
  }

  if (subtitlePollTimer) {
    clearInterval(subtitlePollTimer);
    clearTimeout(subtitlePollTimer);
    subtitlePollTimer = null;
  }

  for (const cleanup of subtitleTextTrackCleanup) {
    cleanup();
  }
  subtitleTextTrackCleanup = [];
}

function startVideoAvailabilityObserver() {
  if (subtitleVideoObserver) {
    return;
  }

  subtitleVideoObserver = new MutationObserver(() => {
    const video = findBestVideo();
    if (!video) {
      return;
    }
    if (video === subtitleVideo && subtitleToggleButton?.isConnected) {
      return;
    }
    if (subtitleVideoRefreshTimer) {
      return;
    }
    subtitleVideoRefreshTimer = setTimeout(() => {
      subtitleVideoRefreshTimer = null;
      initMovieSubtitles();
    }, 500);
  });
  subtitleVideoObserver.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
}

function findBestVideo() {
  return Array.from(document.querySelectorAll("video"))
    .filter((video) => video.clientWidth > 160 && video.clientHeight > 90)
    .sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight))[0] || null;
}

function ensureSubtitleOverlay(video) {
  if (subtitleOverlay?.isConnected) {
    positionSubtitleUi(video);
    return subtitleOverlay;
  }

  subtitleOverlay = document.createElement("div");
  subtitleOverlay.className = "itp-subtitle-overlay";
  subtitleOverlay.setAttribute("aria-live", "polite");
  subtitleOverlay.hidden = true;
  subtitleOverlay.innerHTML = `
    <div class="itp-subtitle-overlay__line itp-subtitle-overlay__line--original"></div>
    <div class="itp-subtitle-overlay__line itp-subtitle-overlay__line--translated"></div>
  `;
  document.documentElement.appendChild(subtitleOverlay);
  positionSubtitleUi(video);
  return subtitleOverlay;
}

function removeSubtitleOverlay() {
  if (subtitleOverlay) {
    subtitleOverlay.remove();
    subtitleOverlay = null;
  }
  lastSubtitleText = "";
  lastRenderedSubtitleText = "";
  subtitleFileCues = [];
  subtitleFileLoadPromise = null;
  subtitleFileSourceUrl = "";
  subtitleFileLastCueId = "";
  subtitleFileTranslatedCache = new Map();
  subtitleFileDiscoveryKey = "";
  subtitleFileDiscoveryRetryAt = 0;
  lastSubtitleSourceAt = 0;
  subtitleNoSourceShown = false;
  subtitleDiagnosticActive = false;
  subtitleOcrRunning = false;
  lastSubtitleOcrAt = 0;
  subtitleOcrCooldownUntil = 0;
  lastOcrSubtitleText = "";
  updateSubtitleDebugStatus({
    source: "idle",
    subtitleFileUrl: "",
    subtitleFileCandidates: 0,
    subtitleFileCueCount: 0,
    lastCueText: "",
    lastError: "",
    preTranslateProgress: "",
    ocrCooldownUntil: 0
  });
}

function ensureSubtitleToggle(video, settings) {
  if (!subtitleToggleButton?.isConnected) {
    subtitleToggleButton = document.createElement("button");
    subtitleToggleButton.type = "button";
    subtitleToggleButton.className = "itp-subtitle-toggle";
    subtitleToggleButton.dataset.itpSubtitleControl = "true";
    subtitleToggleButton.innerHTML = `
      <span class="itp-subtitle-toggle__icon" aria-hidden="true">CC</span>
      <span class="itp-subtitle-toggle__label">Sub</span>
    `;
    subtitleToggleButton.addEventListener("click", toggleMovieSubtitles);
    document.documentElement.appendChild(subtitleToggleButton);
  }

  subtitleToggleButton.classList.toggle("itp-subtitle-toggle--active", Boolean(settings.subtitleEnabled));
  subtitleToggleButton.setAttribute("aria-pressed", String(Boolean(settings.subtitleEnabled)));
  subtitleToggleButton.setAttribute("aria-label", settings.subtitleEnabled ? "Turn movie subtitles off" : "Turn movie subtitles on");
  subtitleToggleButton.title = settings.subtitleEnabled ? "Subtitles on" : "Subtitles off";
  positionSubtitleUi(video);
  return subtitleToggleButton;
}

function removeSubtitleToggle() {
  if (subtitleToggleButton) {
    subtitleToggleButton.remove();
    subtitleToggleButton = null;
  }
}

function updateSubtitleDebugStatus(patch) {
  subtitleDebugStatus = {
    ...subtitleDebugStatus,
    ...patch,
    updatedAt: Date.now()
  };
}

function getSubtitleDebugStatus() {
  const now = Date.now();
  return {
    ...subtitleDebugStatus,
    ocrCooldownSeconds: Math.max(0, Math.ceil((subtitleDebugStatus.ocrCooldownUntil - now) / 1000))
  };
}

function rememberExportedSubtitle(record) {
  if (!record.originalText || !record.translatedText) {
    return;
  }

  const key = `${Math.round(record.start * 10)}|${record.originalText}|${record.translatedText}`;
  if (exportedSubtitleRecords.some((item) => item.key === key)) {
    return;
  }

  exportedSubtitleRecords.push({
    key,
    start: Math.max(0, record.start || 0),
    end: Math.max(record.start || 0, record.end || (record.start || 0) + 3),
    originalText: record.originalText,
    translatedText: record.translatedText
  });
  exportedSubtitleRecords = exportedSubtitleRecords.slice(-2000);
  updateSubtitleDebugStatus({ exportedCount: exportedSubtitleRecords.length });
}

function exportTranslatedSubtitles() {
  const records = exportedSubtitleRecords
    .slice()
    .sort((a, b) => a.start - b.start);

  if (records.length === 0) {
    return {
      filename: "translated-subtitles.srt",
      content: ""
    };
  }

  const content = records.map((record, index) => [
    String(index + 1),
    `${formatSrtTimestamp(record.start)} --> ${formatSrtTimestamp(record.end)}`,
    record.originalText,
    record.translatedText,
    ""
  ].join("\n")).join("\n");

  return {
    filename: `${sanitizeFilename(document.title || "translated-subtitles")}.srt`,
    content
  };
}

async function preTranslateSubtitleFile() {
  const video = findBestVideo();
  if (video && subtitleFileCues.length === 0) {
    await discoverSubtitleFile(video);
  }

  if (subtitleFileCues.length === 0) {
    return {
      started: false,
      total: 0,
      message: "No subtitle file cues available."
    };
  }

  if (subtitlePreTranslateRunning) {
    return {
      started: true,
      total: subtitleFileCues.length,
      message: "Pre-translation is already running."
    };
  }

  subtitlePreTranslateRunning = true;
  updateSubtitleDebugStatus({ source: "pre-translating", preTranslateProgress: `0 / ${subtitleFileCues.length}` });

  runSubtitlePreTranslation();
  return {
    started: true,
    total: subtitleFileCues.length
  };
}

async function runSubtitlePreTranslation() {
  try {
    for (let index = 0; index < subtitleFileCues.length; index += 1) {
      const cue = subtitleFileCues[index];
      if (!subtitleFileTranslatedCache.has(cue.text)) {
        const result = await requestSubtitleTranslation(cue.text, `subtitle file ${subtitleFileSourceUrl || ""}`.trim());
        subtitleFileTranslatedCache.set(cue.text, result.translatedText);
        rememberExportedSubtitle({
          start: cue.start,
          end: cue.end,
          originalText: cue.text,
          translatedText: result.translatedText
        });
        await delay(120);
      }

      if (index % 10 === 0 || index === subtitleFileCues.length - 1) {
        updateSubtitleDebugStatus({
          source: "pre-translating",
          preTranslateProgress: `${index + 1} / ${subtitleFileCues.length}`
        });
      }
    }

    updateSubtitleDebugStatus({
      source: "pre-translated",
      preTranslateProgress: `${subtitleFileCues.length} / ${subtitleFileCues.length}`,
      lastError: ""
    });
  } catch (error) {
    updateSubtitleDebugStatus({
      source: "pre-translate-error",
      lastError: error.message || "Pre-translation failed."
    });
  } finally {
    subtitlePreTranslateRunning = false;
  }
}

function formatSrtTimestamp(seconds) {
  const totalMilliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(totalMilliseconds / 3600000);
  const minutes = Math.floor((totalMilliseconds % 3600000) / 60000);
  const secs = Math.floor((totalMilliseconds % 60000) / 1000);
  const millis = totalMilliseconds % 1000;
  return `${padNumber(hours, 2)}:${padNumber(minutes, 2)}:${padNumber(secs, 2)},${padNumber(millis, 3)}`;
}

function padNumber(value, length) {
  return String(value).padStart(length, "0");
}

function sanitizeFilename(value) {
  return value.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 80) || "translated-subtitles";
}

function refreshSubtitleUiPosition() {
  const video = subtitleVideo || findBestVideo();
  if (video) {
    positionSubtitleUi(video);
  }
}

function positionSubtitleUi(video) {
  if (!video) {
    return;
  }

  const rect = video.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return;
  }

  if (subtitleToggleButton?.isConnected) {
    subtitleToggleButton.style.left = `${Math.max(8, rect.right - 86)}px`;
    subtitleToggleButton.style.top = `${Math.max(8, rect.bottom - 56)}px`;
  }

  if (subtitleOverlay?.isConnected) {
    const width = Math.min(rect.width * 0.92, 980);
    const isTop = subtitleOverlay.classList.contains("itp-subtitle-overlay--top");
    subtitleOverlay.style.width = `${Math.max(220, width)}px`;
    subtitleOverlay.style.left = `${rect.left + rect.width / 2}px`;
    if (isTop) {
      subtitleOverlay.style.top = `${Math.max(12, rect.top + rect.height * 0.08)}px`;
      subtitleOverlay.style.bottom = "auto";
    } else {
      subtitleOverlay.style.top = "";
      subtitleOverlay.style.bottom = `${Math.max(72, window.innerHeight - rect.bottom + rect.height * 0.12)}px`;
    }
  }
}

async function toggleMovieSubtitles(event) {
  event.preventDefault();
  event.stopPropagation();

  const settings = await getSettings();
  const nextEnabled = !settings.subtitleEnabled;
  await chrome.storage.sync.set({ subtitleEnabled: nextEnabled });
  showToast(nextEnabled ? "Movie subtitles on" : "Movie subtitles off");
}

function attachTextTrackListeners(video) {
  for (const track of Array.from(video.textTracks || [])) {
    if (!["subtitles", "captions"].includes(track.kind)) {
      continue;
    }

    track.mode = "hidden";
    const listener = () => handleSubtitleText(getActiveCueText(track), "HTML5 text track");
    track.addEventListener("cuechange", listener);
    subtitleTextTrackCleanup.push(() => track.removeEventListener("cuechange", listener));
    listener();
  }
}

function getActiveCueText(track) {
  return Array.from(track.activeCues || [])
    .map((cue) => cue.text?.trim())
    .filter(Boolean)
    .join("\n");
}

function startSubtitleDomObserver(video) {
  const root = findPlayerRoot(video);
  subtitleObserver = new MutationObserver(() => {
    pollSubtitleSources(video);
  });
  subtitleObserver.observe(root, {
    childList: true,
    subtree: true,
    characterData: true
  });
}

function discoverSubtitleFile(video) {
  if (subtitleFileLoadPromise || subtitleFileCues.length > 0) {
    return subtitleFileLoadPromise;
  }

  const candidates = collectSubtitleResourceCandidates(video);
  const discoveryKey = candidates.join("\n") || "none";
  const now = Date.now();
  if (discoveryKey === subtitleFileDiscoveryKey && now < subtitleFileDiscoveryRetryAt) {
    updateSubtitleDebugStatus({
      subtitleFileCandidates: candidates.length,
      source: candidates.length > 0 ? "no-file" : subtitleDebugStatus.source
    });
    return Promise.resolve([]);
  }

  subtitleFileDiscoveryKey = discoveryKey;
  subtitleFileDiscoveryRetryAt = now + SUBTITLE_FILE_DISCOVERY_RETRY_MS;

  subtitleFileLoadPromise = (async () => {
    updateSubtitleDebugStatus({
      subtitleFileCandidates: candidates.length,
      source: candidates.length > 0 ? "checking-file" : subtitleDebugStatus.source
    });
    console.debug("[Immersive Translate] Subtitle resource candidates", candidates);
    for (const url of candidates) {
      let cues = [];
      try {
        cues = await loadSubtitleCuesFromUrl(url);
      } catch (error) {
        console.debug("[Immersive Translate] Subtitle candidate failed", {
          url,
          error: error.message || String(error)
        });
        continue;
      }
      if (cues.length > 0) {
        subtitleFileCues = cues;
        subtitleFileSourceUrl = url;
        updateSubtitleDebugStatus({
          source: "subtitle-file",
          subtitleFileUrl: url,
          subtitleFileCueCount: cues.length,
          lastError: ""
        });
        subtitleFileDiscoveryRetryAt = 0;
        console.debug("[Immersive Translate] Subtitle file loaded", {
          url,
          cues: cues.length
        });
        return cues;
      }
    }

    console.debug("[Immersive Translate] No subtitle file found", {
      candidates: candidates.length
    });
    updateSubtitleDebugStatus({
      subtitleFileCueCount: 0,
      source: "no-file",
      lastError: candidates.length > 0 ? "No subtitle tracks found in candidate resources." : ""
    });
    subtitleFileLoadPromise = null;
    return [];
  })().catch((error) => {
    console.debug("[Immersive Translate] Subtitle file discovery failed", error);
    updateSubtitleDebugStatus({
      source: "file-error",
      lastError: error.message || "Subtitle file discovery failed."
    });
    subtitleFileLoadPromise = null;
    return [];
  });

  return subtitleFileLoadPromise;
}

function collectSubtitleResourceCandidates(video) {
  const urls = new Set();
  const addUrl = (value, base = location.href) => {
    const absoluteUrl = normalizeResourceUrl(value, base);
    if (isSubtitleResourceUrl(absoluteUrl)) {
      urls.add(absoluteUrl);
    }
  };

  for (const track of Array.from(video.querySelectorAll("track"))) {
    addUrl(track.src);
  }

  for (const element of Array.from(document.querySelectorAll("track, a, source"))) {
    addUrl(element.src || element.href);
  }

  for (const entry of performance.getEntriesByType("resource")) {
    if (SUBTITLE_FILE_URL_PATTERN.test(entry.name) || PLAYLIST_URL_PATTERN.test(entry.name)) {
      addUrl(entry.name);
    }
  }

  const pageText = Array.from(document.scripts)
    .map((script) => script.textContent || "")
    .join("\n");
  for (const match of pageText.matchAll(/https?:\/\/[^\s"'<>\\]+(?:\.vtt|\.srt|\.ass|\.m3u8)(?:[^\s"'<>\\]*)?/gi)) {
    addUrl(match[0]);
  }
  for (const url of extractYouTubeTimedTextUrls(pageText)) {
    addUrl(url);
  }
  for (const match of pageText.matchAll(/["']([^"']+\.(?:vtt|srt|ass|m3u8)(?:[^"']*)?)["']/gi)) {
    addUrl(match[1]);
  }

  return Array.from(urls);
}

function extractYouTubeTimedTextUrls(pageText) {
  const urls = new Set();
  const addTimedTextUrl = (value) => {
    if (!value) {
      return;
    }
    const decoded = decodeYouTubeEscapedUrl(value);
    if (YOUTUBE_TIMEDTEXT_URL_PATTERN.test(decoded)) {
      const url = new URL(decoded, location.href);
      if (!url.searchParams.has("fmt")) {
        url.searchParams.set("fmt", "json3");
      }
      urls.add(url.href);
    }
  };

  for (const match of pageText.matchAll(/"baseUrl"\s*:\s*"((?:\\.|[^"\\])+)"/g)) {
    addTimedTextUrl(match[1]);
  }

  for (const match of pageText.matchAll(/https?:\\?\/\\?\/(?:www\.)?(?:youtube\.com|youtube-nocookie\.com)\\?\/api\\?\/timedtext(?:\\u0026|\\.|[^"'<>\s])+/gi)) {
    addTimedTextUrl(match[0]);
  }

  return Array.from(urls);
}

function decodeYouTubeEscapedUrl(value) {
  const rawValue = value || "";
  try {
    return JSON.parse(`"${rawValue.replace(/"/g, "\\\"")}"`).replace(/&amp;/g, "&");
  } catch {
    return rawValue
      .replace(/\\u0026/g, "&")
      .replace(/\\u003d/g, "=")
      .replace(/\\u003f/g, "?")
      .replace(/\\u0025/g, "%")
      .replace(/\\\//g, "/")
      .replace(/\\"/g, "\"")
      .replace(/&amp;/g, "&");
  }
}

function normalizeResourceUrl(value, base = location.href) {
  if (!value || typeof value !== "string") {
    return "";
  }

  try {
    return new URL(value.trim(), base).href;
  } catch {
    return "";
  }
}

function isSubtitleResourceUrl(url) {
  return /^https?:\/\//i.test(url || "")
    && (SUBTITLE_FILE_URL_PATTERN.test(url) || PLAYLIST_URL_PATTERN.test(url) || YOUTUBE_TIMEDTEXT_URL_PATTERN.test(url));
}

async function loadSubtitleCuesFromUrl(url) {
  const resource = await fetchTextResource(url);
  if (!resource?.text) {
    console.debug("[Immersive Translate] Empty subtitle resource", {
      url,
      finalUrl: resource?.url || "",
      status: resource?.status || 0,
      contentType: resource?.contentType || "",
      textLength: resource?.textLength || 0
    });
    return [];
  }

  if (PLAYLIST_URL_PATTERN.test(resource.url || url) || resource.text.includes("#EXTM3U")) {
    const subtitleUrls = parseSubtitleUrlsFromM3u8(resource.text, resource.url || url);
    console.debug("[Immersive Translate] HLS playlist scanned for subtitles", {
      url: resource.url || url,
      subtitleUrls: subtitleUrls.length,
      closedCaptionsNone: /CLOSED-CAPTIONS=NONE/i.test(resource.text),
      mediaSubtitleTags: (resource.text.match(/#EXT-X-MEDIA[^\n]*TYPE=(?:SUBTITLES|CLOSED-CAPTIONS)/gi) || []).length
    });
    for (const subtitleUrl of subtitleUrls) {
      const cues = await loadSubtitleCuesFromUrl(subtitleUrl);
      if (cues.length > 0) {
        return cues;
      }
    }
    return [];
  }

  if (YOUTUBE_TIMEDTEXT_URL_PATTERN.test(resource.url || url)) {
    return parseYouTubeTimedText(resource.text);
  }

  if (/\.srt(?:[?#]|$)/i.test(resource.url || url)) {
    return parseSrt(resource.text);
  }

  if (/\.ass(?:[?#]|$)/i.test(resource.url || url)) {
    return parseAss(resource.text);
  }

  return parseVtt(resource.text);
}

async function fetchTextResource(url) {
  if (!isSubtitleResourceUrl(url)) {
    throw new Error("Unsupported subtitle resource URL.");
  }

  const response = await chrome.runtime.sendMessage({
    type: "FETCH_TEXT_RESOURCE",
    url
  });

  if (!response?.ok) {
    throw new Error(response?.error || "Could not fetch subtitle resource.");
  }

  return response.data;
}

function parseSubtitleUrlsFromM3u8(text, baseUrl) {
  const urls = [];
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.startsWith("#EXT-X-MEDIA") && /TYPE=SUBTITLES|TYPE=CLOSED-CAPTIONS/i.test(line)) {
      const uri = extractM3u8Attribute(line, "URI");
      if (uri) {
        urls.push(normalizeResourceUrl(uri, baseUrl));
      }
    } else if (!line.startsWith("#") && SUBTITLE_FILE_URL_PATTERN.test(line)) {
      urls.push(normalizeResourceUrl(line, baseUrl));
    } else if (!line.startsWith("#") && PLAYLIST_URL_PATTERN.test(line)) {
      urls.push(normalizeResourceUrl(line, baseUrl));
    }
  }
  return urls.filter(Boolean);
}

function extractM3u8Attribute(line, name) {
  const matcher = new RegExp(`${name}=("[^"]+"|[^,]+)`, "i").exec(line);
  return matcher ? matcher[1].replace(/^"|"$/g, "") : "";
}

function parseYouTubeTimedText(text) {
  const value = (text || "").trim();
  if (!value) {
    return [];
  }

  if (value.startsWith("{")) {
    return parseYouTubeJson3(value);
  }

  return parseYouTubeTimedTextXml(value);
}

function parseYouTubeJson3(text) {
  try {
    const data = JSON.parse(text);
    return (data.events || [])
      .filter((event) => Array.isArray(event.segs) && Number.isFinite(event.tStartMs))
      .map((event) => {
        const cueText = normalizeSubtitleText(event.segs.map((segment) => segment.utf8 || "").join(""));
        const start = event.tStartMs / 1000;
        const duration = Number.isFinite(event.dDurationMs) ? event.dDurationMs / 1000 : 3;
        return {
          id: `${start}-${cueText}`,
          start,
          end: start + Math.max(0.2, duration),
          text: cueText
        };
      })
      .filter((cue) => cue.text)
      .sort((a, b) => a.start - b.start);
  } catch (error) {
    console.debug("[Immersive Translate] Could not parse YouTube json3 captions", error);
    return [];
  }
}

function parseYouTubeTimedTextXml(text) {
  const cues = [];
  const parser = new DOMParser();
  const documentXml = parser.parseFromString(text, "text/xml");
  const nodes = Array.from(documentXml.querySelectorAll("text"));
  for (const node of nodes) {
    const start = Number(node.getAttribute("start"));
    const duration = Number(node.getAttribute("dur")) || 3;
    const cueText = normalizeSubtitleText(node.textContent || "");
    if (!Number.isFinite(start) || !cueText) {
      continue;
    }
    cues.push({
      id: `${start}-${cueText}`,
      start,
      end: start + Math.max(0.2, duration),
      text: cueText
    });
  }
  return cues.sort((a, b) => a.start - b.start);
}

function parseVtt(text) {
  return parseTimedTextBlocks(text.replace(/^\uFEFF?WEBVTT[^\n]*\n/i, ""));
}

function parseSrt(text) {
  return parseTimedTextBlocks(text);
}

function parseTimedTextBlocks(text) {
  const cues = [];
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    const timeIndex = lines.findIndex((line) => line.includes("-->"));
    if (timeIndex < 0) {
      continue;
    }

    const [startRaw, endRaw] = lines[timeIndex].split("-->").map((value) => value.trim().split(/\s+/)[0]);
    const start = parseSubtitleTimestamp(startRaw);
    const end = parseSubtitleTimestamp(endRaw);
    const textLines = lines.slice(timeIndex + 1)
      .map(cleanSubtitleMarkup)
      .filter(Boolean);

    if (Number.isFinite(start) && Number.isFinite(end) && textLines.length > 0) {
      cues.push({
        id: `${start}-${end}-${textLines.join(" ")}`,
        start,
        end,
        text: normalizeSubtitleText(textLines.join("\n"))
      });
    }
  }
  return cues.sort((a, b) => a.start - b.start);
}

function parseAss(text) {
  const cues = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("Dialogue:")) {
      continue;
    }

    const parts = line.substring("Dialogue:".length).split(",");
    if (parts.length < 10) {
      continue;
    }

    const start = parseSubtitleTimestamp(parts[1].trim());
    const end = parseSubtitleTimestamp(parts[2].trim());
    const cueText = cleanSubtitleMarkup(parts.slice(9).join(","));
    if (Number.isFinite(start) && Number.isFinite(end) && cueText) {
      cues.push({
        id: `${start}-${end}-${cueText}`,
        start,
        end,
        text: normalizeSubtitleText(cueText)
      });
    }
  }
  return cues.sort((a, b) => a.start - b.start);
}

function parseSubtitleTimestamp(value) {
  const matcher = /^(\d+:)?(\d{1,2}):(\d{2})([,.](\d{1,3}))?$/.exec(value || "");
  if (!matcher) {
    return Number.NaN;
  }

  const hours = matcher[1] ? Number(matcher[1].slice(0, -1)) : 0;
  const minutes = Number(matcher[2]);
  const seconds = Number(matcher[3]);
  const milliseconds = matcher[5] ? Number(matcher[5].padEnd(3, "0")) : 0;
  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

function cleanSubtitleMarkup(value) {
  return (value || "")
    .replace(/\{\\[^}]+}/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\\N/g, "\n")
    .trim();
}

async function getActiveSubtitleFileCue(video) {
  if (subtitleFileCues.length === 0) {
    return null;
  }

  const settings = await getSettings();
  const currentTime = video.currentTime + (settings.subtitleDelayMs || 0) / 1000;
  return subtitleFileCues.find((cue) => currentTime >= cue.start && currentTime <= cue.end) || null;
}

async function pollSubtitleSources(video) {
  const fileCue = await getActiveSubtitleFileCue(video);
  if (fileCue) {
    lastSubtitleSourceAt = Date.now();
    subtitleNoSourceShown = false;
    subtitleDiagnosticActive = false;
    updateSubtitleDebugStatus({ source: "subtitle-file", lastCueText: fileCue.text, lastError: "" });
    handleSubtitleFileCue(fileCue);
    return;
  }
  subtitleFileLastCueId = "";

  const trackText = getTextFromAnyTrack(video);
  if (trackText) {
    lastSubtitleSourceAt = Date.now();
    subtitleNoSourceShown = false;
    subtitleDiagnosticActive = false;
    updateSubtitleDebugStatus({ source: "html5-track", lastCueText: trackText, lastError: "" });
    handleSubtitleText(trackText, "HTML5 text track");
    return;
  }

  const domText = findVisibleSubtitleText(video);
  if (domText) {
    lastSubtitleSourceAt = Date.now();
    subtitleNoSourceShown = false;
    subtitleDiagnosticActive = false;
    updateSubtitleDebugStatus({ source: "dom-caption", lastCueText: domText, lastError: "" });
    handleSubtitleText(domText, "video subtitle overlay");
    return;
  }

  handleMissingSubtitleSource(video);
}

async function handleMissingSubtitleSource(video = findBestVideo()) {
  if (lastSubtitleText && !subtitleDiagnosticActive) {
    hideSubtitleOverlay();
    return;
  }

  if (video && subtitleFileCues.length === 0 && !subtitleFileLoadPromise) {
    discoverSubtitleFile(video);
  }

  if (maybeEnableYouTubeCaptions()) {
    updateSubtitleDebugStatus({
      source: "enabling-youtube-captions",
      lastError: ""
    });
    return;
  }

  if (isYouTubeWatchPage() && (subtitleFileLoadPromise || Date.now() < subtitleFileDiscoveryRetryAt)) {
    updateSubtitleDebugStatus({
      source: "checking-youtube-captions",
      lastError: ""
    });
    return;
  }

  if (!lastSubtitleSourceAt) {
    lastSubtitleSourceAt = Date.now();
    return;
  }

  await maybeOcrSubtitleFrame(video);
}

function isYouTubeWatchPage() {
  return /(^|\.)youtube\.com$/i.test(location.hostname) && location.pathname === "/watch";
}

function maybeEnableYouTubeCaptions() {
  if (!isYouTubeWatchPage()) {
    return false;
  }

  const now = Date.now();
  if (now - lastYouTubeCaptionEnableAt < 15000) {
    return false;
  }

  const button = document.querySelector(".ytp-subtitles-button");
  if (!button || button.getAttribute("aria-pressed") === "true") {
    return false;
  }

  lastYouTubeCaptionEnableAt = now;
  button.click();
  console.debug("[Immersive Translate] Enabled YouTube captions from player button");
  return true;
}

async function maybeOcrSubtitleFrame(video) {
  const now = Date.now();
  const settings = await getSettings();
  if (settings.subtitleOcrEnabled === false) {
    updateSubtitleDebugStatus({ source: "ocr-off", lastError: "OCR fallback is disabled." });
    return;
  }

  if (!video || subtitleOcrRunning || now < subtitleOcrCooldownUntil || now - lastSubtitleOcrAt < 8000) {
    return;
  }

  subtitleOcrRunning = true;
  lastSubtitleOcrAt = now;

  try {
    updateSubtitleDebugStatus({ source: "ocr", lastError: "" });
    renderSubtitleOverlay("Reading subtitles...", "", true);
    const imageDataUrl = await captureSubtitleRegion(video);
    if (!imageDataUrl) {
      console.debug("[Immersive Translate] OCR subtitle skipped: crop region was too small or unavailable", {
        url: location.href
      });
      updateSubtitleDebugStatus({ source: "ocr-crop-empty", lastError: "Could not crop a usable subtitle area from the video frame." });
      return;
    }
    console.debug("[Immersive Translate] OCR subtitle frame captured", {
      bytes: imageDataUrl.length,
      url: location.href,
      network: "Backend OCR request is sent by the extension service worker."
    });

    const result = await chrome.runtime.sendMessage({
      type: "OCR_SUBTITLE_FRAME",
      imageDataUrl,
      source: settings.source,
      target: settings.target,
      backendUrl: settings.backendUrl,
      context: [
        "Content type: burned-in movie subtitle OCR.",
        document.title ? `Page title: ${document.title}` : "",
        location.href ? `Page URL: ${location.href}` : ""
      ].filter(Boolean).join("\n")
    });

    if (!result?.ok) {
      const error = result?.error || "OCR request failed.";
      const isRateLimited = /429|rate|quota/i.test(error);
      const isConfigurationError = /not available|not configured|disabled|api key|OCR failed/i.test(error);
      if (isRateLimited) {
        subtitleOcrCooldownUntil = Date.now() + 60000;
        updateSubtitleDebugStatus({
          source: "ocr-rate-limited",
          lastError: error,
          ocrCooldownUntil: subtitleOcrCooldownUntil
        });
        console.warn("[Immersive Translate] OCR subtitle rate limited; cooling down for 60s", result);
        renderSubtitleOverlay("OCR rate limited", "Gemini quota/rate limit hit. Waiting 60 seconds before retrying.", false, true);
      } else if (isConfigurationError) {
        subtitleOcrCooldownUntil = Date.now() + 300000;
        updateSubtitleDebugStatus({
          source: "ocr-unavailable",
          lastError: error,
          ocrCooldownUntil: subtitleOcrCooldownUntil
        });
        console.warn("[Immersive Translate] OCR subtitle unavailable; cooling down for 5 minutes", result);
        renderSubtitleOverlay("OCR unavailable", error, false, true);
      } else {
        updateSubtitleDebugStatus({ source: "ocr-error", lastError: error });
        console.debug("[Immersive Translate] OCR subtitle request failed", result);
        hideSubtitleOverlay();
      }
      return;
    }

    if (!result.data?.detected || !result.data.originalText) {
      updateSubtitleDebugStatus({ source: "ocr-no-text", lastError: "OCR did not detect subtitle text." });
      console.debug("[Immersive Translate] OCR subtitle not detected", result);
      hideSubtitleOverlay();
      return;
    }

    const originalText = normalizeSubtitleText(result.data.originalText);
    const translatedText = normalizeSubtitleText(result.data.translatedText);
    if (!originalText || originalText === lastOcrSubtitleText) {
      return;
    }

    lastOcrSubtitleText = originalText;
    lastSubtitleText = originalText;
    subtitleDiagnosticActive = false;
    subtitleNoSourceShown = false;
    updateSubtitleDebugStatus({ source: "ocr", lastCueText: originalText, lastError: "" });
    rememberExportedSubtitle({
      start: video.currentTime,
      end: video.currentTime + 3,
      originalText,
      translatedText: translatedText || originalText
    });
    renderSubtitleOverlay(originalText, translatedText || originalText, false);
    console.debug("[Immersive Translate] OCR subtitle rendered", {
      originalText,
      translatedText
    });
  } catch (error) {
    console.error("[Immersive Translate] OCR subtitle failed", error);
    const isPermissionError = /<all_urls>|activeTab|permission/i.test(error.message || "");
    const isInvalidated = /Extension context invalidated|message channel closed/i.test(error.message || "");
    if (isInvalidated) {
      updateSubtitleDebugStatus({ source: "extension-reloaded", lastError: "Refresh the page after reloading the extension." });
      hideSubtitleOverlay();
      return;
    }
    updateSubtitleDebugStatus({ source: "ocr-error", lastError: error.message || "Could not read burned-in subtitles." });
    renderSubtitleOverlay(
      "OCR unavailable",
      isPermissionError
        ? "Reload the extension and accept the new all-sites permission."
        : error.message || "Could not read burned-in subtitles.",
      false,
      true
    );
  } finally {
    subtitleOcrRunning = false;
  }
}

async function captureSubtitleRegion(video) {
  const previousOverlayHidden = subtitleOverlay?.hidden;
  const previousToggleHidden = subtitleToggleButton?.hidden;
  if (subtitleOverlay) {
    subtitleOverlay.hidden = true;
  }
  if (subtitleToggleButton) {
    subtitleToggleButton.hidden = true;
  }
  await delay(80);

  let captureResponse;
  try {
    captureResponse = await chrome.runtime.sendMessage({ type: "CAPTURE_VISIBLE_TAB" });
  } finally {
    if (subtitleOverlay && previousOverlayHidden !== undefined) {
      subtitleOverlay.hidden = previousOverlayHidden;
    }
    if (subtitleToggleButton && previousToggleHidden !== undefined) {
      subtitleToggleButton.hidden = previousToggleHidden;
    }
  }

  if (!captureResponse?.ok || !captureResponse.data) {
    throw new Error(captureResponse?.error || "Could not capture the video frame.");
  }

  const rect = await getVideoRectInTopViewport(video);
  const image = await loadImage(captureResponse.data);
  const fallbackViewport = getCaptureViewportSize();
  const viewport = {
    width: rect.viewportWidth || fallbackViewport.width,
    height: rect.viewportHeight || fallbackViewport.height
  };
  const scaleX = image.naturalWidth / viewport.width;
  const scaleY = image.naturalHeight / viewport.height;
  const cropTop = rect.top + rect.height * 0.42;
  const cropBottom = rect.bottom - Math.max(8, rect.height * 0.02);
  const cropLeft = rect.left + rect.width * 0.04;
  const cropRight = rect.right - rect.width * 0.04;
  const sourceX = Math.max(0, Math.floor(cropLeft * scaleX));
  const sourceY = Math.max(0, Math.floor(cropTop * scaleY));
  const sourceWidth = Math.min(image.naturalWidth - sourceX, Math.floor((cropRight - cropLeft) * scaleX));
  const sourceHeight = Math.min(image.naturalHeight - sourceY, Math.floor((cropBottom - cropTop) * scaleY));

  if (sourceWidth < 120 || sourceHeight < 40) {
    return "";
  }
  console.debug("[Immersive Translate] OCR crop region", {
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    videoWidth: Math.round(rect.width),
    videoHeight: Math.round(rect.height),
    viewportWidth: Math.round(viewport.width),
    viewportHeight: Math.round(viewport.height),
    frameOffsetKnown: rect.frameOffsetKnown
  });

  const canvas = document.createElement("canvas");
  canvas.width = Math.min(1280, sourceWidth);
  canvas.height = Math.max(1, Math.round(sourceHeight * (canvas.width / sourceWidth)));

  const context = canvas.getContext("2d");
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.86);
}

async function getVideoRectInTopViewport(video) {
  const rect = video.getBoundingClientRect();
  const adjusted = {
    top: rect.top,
    bottom: rect.bottom,
    left: rect.left,
    right: rect.right,
    width: rect.width,
    height: rect.height,
    viewportWidth: 0,
    viewportHeight: 0,
    frameOffsetKnown: window === window.top
  };

  if (window === window.top) {
    adjusted.viewportWidth = window.innerWidth;
    adjusted.viewportHeight = window.innerHeight;
    return adjusted;
  }

  const parentFrameRect = await requestParentFrameRect();
  if (parentFrameRect) {
    adjusted.top += parentFrameRect.top;
    adjusted.bottom += parentFrameRect.top;
    adjusted.left += parentFrameRect.left;
    adjusted.right += parentFrameRect.left;
    adjusted.viewportWidth = parentFrameRect.viewportWidth || 0;
    adjusted.viewportHeight = parentFrameRect.viewportHeight || 0;
    adjusted.frameOffsetKnown = true;
    return adjusted;
  }

  try {
    const frame = window.frameElement;
    const frameRect = frame?.getBoundingClientRect();
    if (frameRect) {
      adjusted.top += frameRect.top;
      adjusted.bottom += frameRect.top;
      adjusted.left += frameRect.left;
      adjusted.right += frameRect.left;
      adjusted.viewportWidth = window.innerWidth;
      adjusted.viewportHeight = window.innerHeight;
      adjusted.frameOffsetKnown = true;
    }
  } catch (error) {
    console.debug("[Immersive Translate] Could not resolve iframe offset for OCR crop", {
      error: error.message || String(error)
    });
  }

  return adjusted;
}

function requestParentFrameRect() {
  if (window === window.top || !window.parent) {
    return Promise.resolve(null);
  }

  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      window.removeEventListener("message", listener);
      resolve(null);
    }, 300);

    const listener = (event) => {
      if (event.source !== window.parent) {
        return;
      }
      if (event.data?.type !== SUBTITLE_FRAME_RECT_RESPONSE || event.data.requestId !== requestId) {
        return;
      }
      clearTimeout(timeout);
      window.removeEventListener("message", listener);
      resolve(event.data.rect || null);
    };

    window.addEventListener("message", listener);
    window.parent.postMessage({
      type: SUBTITLE_FRAME_RECT_REQUEST,
      requestId
    }, "*");
  });
}

function handleSubtitleFrameRectMessage(event) {
  if (event.data?.type !== SUBTITLE_FRAME_RECT_REQUEST) {
    return;
  }

  const frames = Array.from(document.querySelectorAll("iframe, frame"));
  const frame = frames.find((candidate) => candidate.contentWindow === event.source);
  if (!frame) {
    return;
  }

  const rect = frame.getBoundingClientRect();
  event.source.postMessage({
    type: SUBTITLE_FRAME_RECT_RESPONSE,
    requestId: event.data.requestId,
    rect: {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    }
  }, "*");
}

function getCaptureViewportSize() {
  try {
    if (window.top?.innerWidth && window.top?.innerHeight) {
      return {
        width: window.top.innerWidth,
        height: window.top.innerHeight
      };
    }
  } catch (error) {
    console.debug("[Immersive Translate] Could not resolve top viewport size for OCR crop", {
      error: error.message || String(error)
    });
  }

  return {
    width: window.innerWidth,
    height: window.innerHeight
  };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load captured frame."));
    image.src = src;
  });
}


function getTextFromAnyTrack(video) {
  for (const track of Array.from(video.textTracks || [])) {
    const text = getActiveCueText(track);
    if (text) {
      return text;
    }
  }
  return "";
}

function findVisibleSubtitleText(video) {
  const youtubeText = findYouTubeCaptionText(video);
  if (youtubeText) {
    return youtubeText;
  }

  const root = findPlayerRoot(video);
  const videoRect = video.getBoundingClientRect();
  const selectorCandidates = Array.from(root.querySelectorAll(SUBTITLE_SELECTOR))
    .filter((element) => element !== subtitleOverlay && !element.closest(".itp-subtitle-overlay"))
    .filter((element) => isVisibleSubtitleCandidate(element, videoRect))
    .map((element) => element.innerText?.trim())
    .filter(Boolean);

  if (selectorCandidates.length > 0) {
    return normalizeSubtitleText(selectorCandidates.join("\n"));
  }

  const candidates = Array.from(root.querySelectorAll(GENERIC_SUBTITLE_TEXT_SELECTOR))
    .filter((element) => isVisibleSubtitleCandidate(element, videoRect, true))
    .filter((element, index, elements) => !elements.some((candidate) => candidate !== element && element.contains(candidate)))
    .map((element) => element.innerText?.trim())
    .filter(Boolean);

  return normalizeSubtitleText(candidates.join("\n"));
}

function findYouTubeCaptionText(video) {
  if (!isYouTubeWatchPage()) {
    return "";
  }

  const videoRect = video.getBoundingClientRect();
  const seen = new Set();
  const segments = Array.from(document.querySelectorAll(YOUTUBE_CAPTION_TEXT_SELECTOR))
    .filter((element) => element !== subtitleOverlay && !element.closest(".itp-subtitle-overlay"))
    .filter((element) => {
      const style = window.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
        return false;
      }

      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return false;
      }

      return rect.bottom >= videoRect.top
        && rect.top <= videoRect.bottom
        && rect.right >= videoRect.left
        && rect.left <= videoRect.right;
    })
    .map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        text: (element.innerText || element.textContent || "").trim(),
        top: Math.round(rect.top),
        left: Math.round(rect.left)
      };
    })
    .filter((segment) => {
      if (!segment.text) {
        return false;
      }

      const key = `${segment.text}|${segment.top}|${segment.left}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.top - b.top || a.left - b.left)
    .map((segment) => segment.text);

  const text = normalizeSubtitleText(segments.join(" "));
  return looksLikeSubtitleText(text) ? text : "";
}

function findPlayerRoot(video) {
  let current = video.parentElement;
  let best = current || document.body;
  const videoRect = video.getBoundingClientRect();
  const videoArea = Math.max(1, videoRect.width * videoRect.height);

  while (current && current !== document.body) {
    const rect = current.getBoundingClientRect();
    const areaRatio = (rect.width * rect.height) / videoArea;
    const className = typeof current.className === "string" ? current.className : "";
    const identity = `${current.id || ""} ${className}`.toLowerCase();
    const looksLikePlayer = /\b(video|player|jwplayer|vjs|plyr|dplayer|artplayer|xgplayer)\b/.test(identity);
    const closelyWrapsVideo = rect.width >= videoRect.width
      && rect.height >= videoRect.height
      && rect.width <= Math.max(videoRect.width * 1.8, videoRect.width + 420)
      && rect.height <= Math.max(videoRect.height * 1.7, videoRect.height + 260)
      && areaRatio <= 3.2;

    if (looksLikePlayer || closelyWrapsVideo) {
      best = current;
    }
    current = current.parentElement;
  }

  return best;
}

function isVisibleSubtitleCandidate(element, videoRect, generic = false) {
  if (element === subtitleOverlay || element === subtitleToggleButton) {
    return false;
  }
  if (element.closest(".itp-subtitle-overlay, .itp-subtitle-toggle")) {
    return false;
  }
  if (element.closest(SUBTITLE_CONTROL_SELECTOR)) {
    return false;
  }
  if (generic && element.closest("[aria-label]")) {
    return false;
  }

  const style = window.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
    return false;
  }

  const text = element.innerText?.trim();
  if (!text || text.length > 500) {
    return false;
  }
  if (!looksLikeSubtitleText(text)) {
    return false;
  }

  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    return false;
  }

  const overlapsVideo = rect.bottom >= videoRect.top
    && rect.top <= videoRect.bottom
    && rect.right >= videoRect.left
    && rect.left <= videoRect.right;
  if (!overlapsVideo) {
    return false;
  }

  if (!generic) {
    return true;
  }

  const centerX = rect.left + rect.width / 2;
  const insideHorizontalCenter = centerX >= videoRect.left + videoRect.width * 0.12
    && centerX <= videoRect.right - videoRect.width * 0.12;
  const lowerHalf = rect.top >= videoRect.top + videoRect.height * 0.45;
  const notControlBar = rect.bottom <= videoRect.bottom - Math.max(24, videoRect.height * 0.05);
  const compactEnough = rect.width <= videoRect.width * 0.9 && rect.height <= videoRect.height * 0.28;

  return insideHorizontalCenter && lowerHalf && notControlBar && compactEnough;
}

function looksLikeSubtitleText(text) {
  const normalized = normalizeSubtitleText(text);
  if (!normalized || normalized.length < 2 || normalized.length > 180) {
    return false;
  }
  if (/^\d{1,2}:\d{2}(\s*\/\s*\d{1,2}:\d{2})?$/.test(normalized)) {
    return false;
  }
  if (/\d{1,2}:\d{2}\s*\/\s*\d{1,2}:\d{2}/.test(normalized)) {
    return false;
  }
  if (/^[\d\s:/.-]+$/.test(normalized)) {
    return false;
  }
  if (/^(play|pause|volume|settings|fullscreen|share|next|previous|sub|cc|off|on)$/i.test(normalized)) {
    return false;
  }
  if (/^(?:\d{1,2}:\d{2}\s*)?(?:\/\s*\d{1,2}:\d{2}\s*)?(?:on|off)$/i.test(normalized)) {
    return false;
  }

  return /[\p{L}]/u.test(normalized);
}

async function handleSubtitleText(text, sourceLabel) {
  const normalizedText = normalizeSubtitleText(text);
  if (!normalizedText) {
    handleMissingSubtitleSource();
    return;
  }

  if (normalizedText === lastSubtitleText) {
    return;
  }

  subtitleDiagnosticActive = false;
  lastSubtitleText = normalizedText;
  const requestId = ++activeSubtitleRequestId;
  renderSubtitleOverlay(normalizedText, "", true);

  try {
    const result = await requestSubtitleTranslation(normalizedText, sourceLabel);
    if (requestId !== activeSubtitleRequestId) {
      return;
    }
    const video = findBestVideo();
    rememberExportedSubtitle({
      start: video?.currentTime || 0,
      end: (video?.currentTime || 0) + 3,
      originalText: normalizedText,
      translatedText: result.translatedText
    });
    renderSubtitleOverlay(normalizedText, result.translatedText, false);
  } catch (error) {
    if (requestId !== activeSubtitleRequestId) {
      return;
    }
    console.warn("[Immersive Translate] Subtitle translation failed", {
      source: sourceLabel,
      text: normalizedText,
      error: error.message || String(error),
      backendUrl: (await getSettings()).backendUrl
    });
    updateSubtitleDebugStatus({
      source: "translation-error",
      lastCueText: normalizedText,
      lastError: error.message || "Subtitle translation failed."
    });
    renderSubtitleOverlay(normalizedText, "Translation unavailable", false, true);
  }
}

async function handleSubtitleFileCue(cue) {
  if (!cue?.text || cue.id === subtitleFileLastCueId) {
    return;
  }

  subtitleFileLastCueId = cue.id;
  lastSubtitleText = cue.text;
  const cached = subtitleFileTranslatedCache.get(cue.text);
  if (cached) {
    renderSubtitleOverlay(cue.text, cached, false);
    return;
  }

  renderSubtitleOverlay(cue.text, "", true);

  try {
    const result = await requestSubtitleTranslation(cue.text, `subtitle file ${subtitleFileSourceUrl || ""}`.trim());
    subtitleFileTranslatedCache.set(cue.text, result.translatedText);
    if (subtitleFileLastCueId === cue.id) {
      rememberExportedSubtitle({
        start: cue.start,
        end: cue.end,
        originalText: cue.text,
        translatedText: result.translatedText
      });
      renderSubtitleOverlay(cue.text, result.translatedText, false);
    }
  } catch (error) {
    if (subtitleFileLastCueId === cue.id) {
      console.warn("[Immersive Translate] Subtitle file cue translation failed", {
        url: subtitleFileSourceUrl,
        text: cue.text,
        error: error.message || String(error),
        backendUrl: (await getSettings()).backendUrl
      });
      updateSubtitleDebugStatus({
        source: "translation-error",
        lastCueText: cue.text,
        lastError: error.message || "Subtitle translation failed."
      });
      renderSubtitleOverlay(cue.text, "Translation unavailable", false, true);
    }
  }
}

async function requestSubtitleTranslation(text, sourceLabel) {
  const settings = await getSettings();
  const context = [
    `Content type: movie subtitle dialogue.`,
    `Subtitle source: ${sourceLabel}.`,
    document.title ? `Page title: ${document.title}` : "",
    location.href ? `Page URL: ${location.href}` : "",
    "Translate naturally for subtitles. Keep it concise, conversational, and easy to read on screen."
  ].filter(Boolean).join("\n");

  return chrome.runtime.sendMessage({
    type: "TRANSLATE_TEXT",
    text,
    context: appendGlossaryToContext(context, settings.glossary),
    source: settings.source,
    target: settings.target,
    backendUrl: settings.backendUrl
  }).then((response) => {
    if (!response?.ok) {
      throw new Error(response?.error || "Subtitle translation failed.");
    }
    return response.data;
  });
}

async function renderSubtitleOverlay(originalText, translatedText, loading, error = false) {
  const settings = await getSettings();
  const video = findBestVideo();
  if (!video || !settings.subtitleEnabled) {
    hideSubtitleOverlay();
    return;
  }

  ensureSubtitleOverlay(video);
  if (lastRenderedSubtitleText === `${originalText}|${translatedText}|${loading}|${error}|${settings.subtitleMode}`) {
    return;
  }
  lastRenderedSubtitleText = `${originalText}|${translatedText}|${loading}|${error}|${settings.subtitleMode}`;

  ensureSubtitleToggle(video, settings);
  subtitleOverlay.className = `itp-subtitle-overlay itp-subtitle-overlay--${settings.subtitlePosition || "bottom"}${loading ? " itp-subtitle-overlay--loading" : ""}${error ? " itp-subtitle-overlay--error" : ""}`;
  subtitleOverlay.style.setProperty("--itp-subtitle-font-size", `${settings.subtitleFontSize || DEFAULT_SETTINGS.subtitleFontSize}px`);
  positionSubtitleUi(video);

  const original = subtitleOverlay.querySelector(".itp-subtitle-overlay__line--original");
  const translated = subtitleOverlay.querySelector(".itp-subtitle-overlay__line--translated");

  original.textContent = originalText;
  translated.textContent = loading ? "Translating..." : translatedText;
  original.hidden = settings.subtitleMode === "translation";
  translated.hidden = settings.subtitleMode === "original";
  subtitleOverlay.hidden = false;
}

function hideSubtitleOverlay() {
  if (subtitleOverlay) {
    subtitleOverlay.hidden = true;
  }
}

function normalizeSubtitleText(text) {
  return (text || "")
    .replace(/\s+/g, " ")
    .replace(/\[[^\]]+]/g, "")
    .trim();
}

function buildTranslationContext(element) {
  const parts = [
    document.title ? `Page title: ${document.title}` : "",
    location.href ? `Page URL: ${location.href}` : ""
  ];

  if (element) {
    const nearbyText = collectNearbyText(element);
    if (nearbyText) {
      parts.push(`Nearby page text: ${nearbyText}`);
    }
  } else if (currentRange) {
    const container = currentRange.commonAncestorContainer;
    const parent = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
    const nearbyText = parent ? collectNearbyText(parent) : "";
    if (nearbyText) {
      parts.push(`Nearby selection text: ${nearbyText}`);
    }
  }

  return parts.filter(Boolean).join("\n").slice(0, 2000);
}

function appendGlossaryToContext(context, glossary) {
  if (!glossary || !glossary.trim()) {
    return context;
  }

  const glossaryText = glossary.trim().slice(0, 1200);
  return [
    context,
    "Glossary / required term mappings:",
    glossaryText,
    "Respect the glossary when translating."
  ].filter(Boolean).join("\n").slice(0, 2000);
}

function collectNearbyText(element) {
  const candidates = [
    element.previousElementSibling,
    element,
    element.nextElementSibling
  ];

  return candidates
    .filter(Boolean)
    .map((candidate) => candidate.innerText?.trim())
    .filter(Boolean)
    .join("\n")
    .replace(/\s+/g, " ")
    .slice(0, 1200);
}

function getSettings() {
  return chrome.storage.sync.get(DEFAULT_SETTINGS);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function positionFloatingElement(element, rect) {
  const margin = 10;
  const width = Math.min(420, window.innerWidth - margin * 2);
  const left = Math.min(
    Math.max(margin, rect.left + window.scrollX),
    window.scrollX + window.innerWidth - width - margin
  );
  const top = rect.bottom + window.scrollY + margin;
  element.style.left = `${left}px`;
  element.style.top = `${Math.max(margin, top)}px`;
}

function showToast(message) {
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "itp-toast";
    document.documentElement.appendChild(toast);
  }

  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toast.hideTimer);
  toast.hideTimer = setTimeout(() => {
    toast.hidden = true;
  }, 1400);
}
