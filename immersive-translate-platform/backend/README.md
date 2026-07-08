# Backend

Spring Boot 3 backend for the Immersive Translate Platform.

## Requirements

- Java 21
- Maven
- LibreTranslate running locally at `http://localhost:5000`, or a Gemini API key

## Configuration

Edit `src/main/resources/application.yml`:

```yaml
translation:
  provider: libretranslate

libretranslate:
  base-url: http://localhost:5000
  timeout: 5s

gemini:
  base-url: https://generativelanguage.googleapis.com
  model: gemini-2.5-flash
  api-key: ${GEMINI_API_KEY:}
  timeout: 15s
```

Use LibreTranslate for local free development:

```yaml
translation:
  provider: libretranslate
```

Use Gemini when you want other users to use the extension without running LibreTranslate:

```yaml
translation:
  provider: gemini
```

Then set the API key before starting the backend:

```powershell
$env:GEMINI_API_KEY="your-api-key"
mvn spring-boot:run
```

Do not put the Gemini API key in the Chrome extension. The extension calls this backend, and the backend calls Gemini.

## Run

```bash
mvn spring-boot:run
```

## Test

```bash
mvn test
```

## API

```text
GET /api/health
GET /api/languages
POST /api/translate
```

Translate request:

```json
{
  "text": "Hello world",
  "source": "auto",
  "target": "vi"
}
```

Translate response:

```json
{
  "translatedText": "Xin chao the gioi",
  "source": "auto",
  "target": "vi",
  "cached": false
}
```
