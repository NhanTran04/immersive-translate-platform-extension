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

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  await chrome.storage.sync.set({ ...DEFAULT_SETTINGS, ...existing });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((error) => sendResponse({ ok: false, error: error.message || "Request failed" }));
  return true;
});

async function handleMessage(message) {
  if (message.type === "HEALTH_CHECK") {
    return healthCheck(message.backendUrl);
  }

  if (message.type === "GET_LANGUAGES") {
    return getLanguages(message.backendUrl);
  }

  if (message.type === "TRANSLATE_TEXT") {
    return translateText(message);
  }

  if (message.type === "CAPTURE_VISIBLE_TAB") {
    return captureVisibleTab();
  }

  if (message.type === "OCR_SUBTITLE_FRAME") {
    return ocrSubtitleFrame(message);
  }

  if (message.type === "FETCH_TEXT_RESOURCE") {
    return fetchTextResource(message.url);
  }

  throw new Error("Unsupported message type.");
}

async function healthCheck(backendUrl) {
  return fetchJson(`${normalizeBackendUrl(backendUrl)}/api/health`, {
    method: "GET",
    timeoutMs: 3000
  });
}

async function getLanguages(backendUrl) {
  return fetchJson(`${normalizeBackendUrl(backendUrl)}/api/languages`, {
    method: "GET",
    timeoutMs: 5000
  });
}

async function translateText(message) {
  const settings = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  const text = (message.text || "").trim();
  const context = (message.context || "").trim().slice(0, 2000);
  const source = message.source || settings.source || DEFAULT_SETTINGS.source;
  const target = message.target || settings.target || DEFAULT_SETTINGS.target;
  const backendUrl = normalizeBackendUrl(message.backendUrl || settings.backendUrl);

  if (!text) {
    throw new Error("No text to translate.");
  }

  const cacheKey = `translation:v2:${hashString(`${backendUrl}|${source}|${target}|${context}|${text}`)}`;
  const cached = await chrome.storage.local.get(cacheKey);
  if (cached[cacheKey]?.translatedText) {
    return { ...cached[cacheKey], cached: true };
  }

  const response = await fetchJson(`${backendUrl}/api/translate`, {
    method: "POST",
    timeoutMs: 10000,
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ text, source, target, context })
  });

  const value = {
    translatedText: response.translatedText,
    source: response.source || source,
    target: response.target || target,
    cached: Boolean(response.cached),
    savedAt: Date.now()
  };
  await chrome.storage.local.set({ [cacheKey]: value });
  return value;
}

async function captureVisibleTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab?.windowId) {
    throw new Error("No active tab available for capture.");
  }

  return chrome.tabs.captureVisibleTab(tab.windowId, {
    format: "jpeg",
    quality: 72
  });
}

async function ocrSubtitleFrame(message) {
  const settings = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  const backendUrl = normalizeBackendUrl(message.backendUrl || settings.backendUrl);
  const imageDataUrl = message.imageDataUrl || "";

  if (!imageDataUrl) {
    throw new Error("No subtitle image to OCR.");
  }

  console.debug("[Immersive Translate] OCR subtitle request", {
    backendUrl,
    imageBytes: imageDataUrl.length
  });

  const response = await fetchJson(`${backendUrl}/api/subtitles/ocr`, {
    method: "POST",
    timeoutMs: 15000,
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      imageDataUrl,
      source: message.source || settings.source || DEFAULT_SETTINGS.source,
      target: message.target || settings.target || DEFAULT_SETTINGS.target,
      context: message.context || ""
    })
  });

  console.debug("[Immersive Translate] OCR subtitle response", response);
  return response;
}

async function fetchTextResource(url) {
  if (!/^https?:\/\//i.test(url || "")) {
    throw new Error("Unsupported subtitle resource URL.");
  }

  const response = await fetch(url, {
    method: "GET",
    credentials: "omit"
  });

  if (!response.ok) {
    throw new Error(`Subtitle resource returned ${response.status}`);
  }

  const text = await response.text();
  return {
    url: response.url || url,
    status: response.status,
    contentType: response.headers.get("content-type") || "",
    textLength: text.length,
    text
  };
}

async function fetchJson(url, options) {
  const timeoutMs = options.timeoutMs || 8000;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });

    if (!response.ok) {
      const detail = await safeErrorMessage(response);
      console.warn("[Immersive Translate] Backend request failed", {
        url,
        status: response.status,
        detail
      });
      throw new Error(detail || `Backend returned ${response.status}`);
    }

    return response.json();
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Backend request timed out.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function safeErrorMessage(response) {
  try {
    const body = await response.json();
    return body.message || body.error;
  } catch {
    return "";
  }
}

function normalizeBackendUrl(value) {
  return (value || DEFAULT_SETTINGS.backendUrl).replace(/\/+$/, "");
}

function hashString(value) {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash) ^ value.charCodeAt(index);
  }
  return (hash >>> 0).toString(36);
}
