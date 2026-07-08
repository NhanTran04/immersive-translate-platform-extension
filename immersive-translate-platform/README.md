# Immersive Translate Platform

Immersive Translate Platform is a Chrome Extension plus Spring Boot backend for translating web content directly in the browser. The extension handles the browser UI and page integration, while the backend keeps translation, OCR, and speech-related services outside of the extension.

## Features

- Translate selected text from any web page.
- Translate readable content on the current page.
- Translate custom text from the extension popup.
- Show bilingual subtitles over videos.
- Read subtitles from HTML5 text tracks, DOM captions, subtitle files, HLS playlists, and YouTube captions.
- Fallback to OCR for burned-in video subtitles when OCR is configured.
- Pre-translate and export subtitle records as `.srt`.
- Use glossary entries to keep important terms translated consistently.
- Route translation through Gemini or LibreTranslate, with LibreTranslate fallback when Gemini is unavailable or rate limited.

## Project Structure

```text
.
|-- backend/                 Spring Boot API server
|   |-- src/main/java/       Controllers, services, providers, and config classes
|   |-- src/main/resources/  Spring configuration
|   |-- src/test/java/       Backend tests
|   `-- pom.xml              Maven project file
|-- extension/               Chrome Extension source
|   |-- manifest.json        Manifest V3 configuration
|   |-- popup.*              Extension popup UI and behavior
|   |-- background.js        Service worker for backend/API calls
|   |-- content.js           Page translation and subtitle logic
|   |-- styles.css           Injected page styles
|   `-- icons/               Extension icons
|-- scripts/                 Helper scripts
|-- BAO_CAO_EXTENSION.md     Vietnamese project report
`-- README.md                Project overview
```

## Backend

The backend is a Java 21 / Spring Boot 3 application. It exposes APIs used by the extension and delegates translation/OCR work to configured providers.

Main backend responsibilities:

- Health and language endpoints.
- Text translation.
- Translation provider routing.
- Gemini and LibreTranslate provider support.
- OCR for subtitle frames through Gemini Vision or Tesseract.
- Optional speech-to-text endpoint for future audio/video workflows.

### Backend API

```text
GET  /api/health
GET  /api/languages
POST /api/translate
POST /api/subtitles/ocr
POST /api/speech/transcribe
```

Example translation request:

```json
{
  "text": "Hello world",
  "source": "auto",
  "target": "vi",
  "context": "Optional page or subtitle context"
}
```

## Chrome Extension

The extension is built with plain HTML, CSS, and JavaScript using Chrome Extension Manifest V3.

Main extension responsibilities:

- `popup.js`: user settings, backend health check, language loading, manual text translation, page translation controls, subtitle controls, and subtitle debug status.
- `background.js`: service worker that calls backend APIs, fetches subtitle resources, captures visible tabs for OCR, and caches translation results.
- `content.js`: injected page script for selection translation, full-page translation, video subtitle detection, subtitle overlay rendering, OCR fallback, and subtitle export.

## Requirements

- Java 21
- Maven
- Google Chrome or a Chromium-based browser
- Optional: LibreTranslate running at `http://localhost:5000`
- Optional: Tesseract installed locally for OCR fallback
- Optional: Gemini API key for Gemini translation/OCR

## Configuration

Backend configuration lives in:

```text
backend/src/main/resources/application.yml
```

Use environment variables for secrets whenever possible. Do not store API keys in the extension source.

Common settings:

```yaml
server:
  port: 8080

translation:
  provider: gemini
  fallback-to-libre-translate: true

libretranslate:
  base-url: http://localhost:5000

gemini:
  api-key: ${GEMINI_API_KEY:}
```

## Run the Backend

```bash
cd backend
mvn spring-boot:run
```

The backend runs at:

```text
http://localhost:8080
```

To run tests:

```bash
cd backend
mvn test
```

## Load the Extension

1. Open `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select the `extension/` directory.
5. Open the extension popup and verify the Backend API URL, usually `http://localhost:8080`.

After editing extension files, reload the extension from `chrome://extensions` and refresh the target web page.

## Typical Test Flow

1. Start the backend.
2. Load the extension in Chrome.
3. Open any web page and select text, then click the floating translate button.
4. Open the popup and use `Translate current page`.
5. Enter text in the popup translator and translate it.
6. Open a video page, enable movie subtitles, and check the bilingual subtitle overlay.
7. Use `Clear translations` to restore translated page content.

## Notes and Limitations

- Full-page translation works by translating individual text nodes and selected attributes, not by rewriting the entire HTML document.
- Some websites block subtitle files, render subtitles in canvas, or use protected iframes, so subtitle extraction may fall back to OCR.
- LibreTranslate translates text only. It cannot extract text from video frames; OCR requires Gemini Vision or Tesseract.
- OCR quality depends on frame clarity, subtitle size, contrast, crop accuracy, and installed OCR languages.
- Long pages and long subtitle files can take time because translation requests are processed in batches or sequential queues.
