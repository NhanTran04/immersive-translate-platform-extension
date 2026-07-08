# Bao cao Extension Immersive Translate Platform

## 1. Tong quan

Immersive Translate Platform la mot tien ich mo rong cho Chrome duoc xay dung theo mo hinh Chrome Extension Manifest V3. Extension cho phep nguoi dung dich nhanh noi dung tren trang web, dich van ban duoc boi den, va hien thi phu de song ngu tren cac trang co video. He thong khong goi truc tiep nha cung cap dich tu extension, ma gui yeu cau den mot backend Spring Boot chay rieng de xu ly dich, OCR va cac tac vu lien quan.

Muc tieu cua extension la tao trai nghiem dich tien loi ngay trong trinh duyet, dac biet huong den nguoi dung can doc web tieng nuoc ngoai hoac xem video co phu de.

## 2. Cac phan da xay dung

### 2.1. Chrome Extension

Thu muc `extension/` chua toan bo ma nguon cua tien ich mo rong:

- `manifest.json`: khai bao extension theo Manifest V3, quyen truy cap, popup, background service worker va content script.
- `popup.html`, `popup.css`, `popup.js`: giao dien dieu khien extension.
- `content.js`: script duoc chen vao trang web de xu ly dich van ban, dich trang va phu de.
- `background.js`: service worker trung gian, nhan message tu popup/content script va goi API backend.
- `styles.css`: style cho cac thanh phan hien thi tren trang web nhu nut dich, tooltip dich, toast va overlay phu de.
- `icons/`: bo icon cua extension.

### 2.2. Backend Spring Boot

Thu muc `backend/` chua backend Java Spring Boot 3, su dung Java 21 va Maven. Backend dong vai tro API trung gian giua extension va cac cong cu dich/OCR.

Nhung thanh phan chinh:

- Controller API: `HealthController`, `LanguageController`, `TranslateController`, `SubtitleOcrController`, `SpeechController`.
- Service dich: `TranslationService`, `TranslationProviderRouter`, `GeminiTranslationProvider`, `LibreTranslateTranslationProvider`.
- Service OCR phu de: `SubtitleOcrService`, `TesseractOcrService`.
- Service nhan dien giong noi: `WhisperSpeechService`.
- Cau hinh: `application.yml` va cac class properties trong package `config`.

Backend ho tro chon provider dich qua cau hinh, gom Gemini va LibreTranslate. LibreTranslate co the chay local, con Gemini phu hop khi trien khai backend cho nguoi dung khac su dung ma khong can cai LibreTranslate.

## 3. Phan xay dung extension

Phan extension duoc xay dung de chay truc tiep trong Chrome, chen cac thanh phan can thiet vao trang web va giao tiep voi backend thong qua service worker. Khi xay dung extension, he thong duoc chia thanh ba lop chinh: popup de nguoi dung dieu khien, content script de xu ly noi dung tren trang, va background service worker de goi API backend.

### 3.1. Xay dung file manifest

File `manifest.json` dinh nghia extension theo chuan Manifest V3. Cac phan da cau hinh gom:

- Ten, mo ta va phien ban extension.
- Quyen `storage` de luu cau hinh nguoi dung.
- Quyen `tabs` de giao tiep voi tab dang mo va chup anh tab khi dung OCR.
- `host_permissions` voi `<all_urls>` de extension co the hoat dong tren nhieu trang web.
- Popup mac dinh la `popup.html`.
- Background service worker la `background.js`.
- Content script la `content.js`, duoc chen vao moi trang o thoi diem `document_idle`.
- File CSS `styles.css` duoc chen kem content script de hien nut dich, tooltip va overlay phu de.

### 3.2. Xay dung popup dieu khien

Popup la giao dien nguoi dung nhin thay khi bam vao icon extension. Phan nay duoc xay bang HTML, CSS va JavaScript thuan, khong dung framework ngoai.

Popup da duoc xay voi cac nhom dieu khien:

- Cong tac bat/tat extension.
- Chon ngon ngu nguon va ngon ngu dich.
- Nhap Backend API URL.
- Bat/tat phu de phim.
- Chon che do phu de: song ngu, chi ban dich hoac chi ban goc.
- Chon vi tri phu de, co chu va delay.
- Bat/tat OCR fallback.
- Nhap glossary de ep cach dich thuat ngu.
- Nut dich trang hien tai.
- Nut pre-translate phu de.
- Nut export phu de.
- Nut xoa ban dich tren trang.
- Bang debug phu de.

Khi popup duoc mo, `popup.js` doc cau hinh tu `chrome.storage.sync`, gan gia tri vao form, goi backend de kiem tra `/api/health`, lay danh sach ngon ngu tu `/api/languages`, sau do cap nhat trang thai hien thi cho nguoi dung.

### 3.3. Xay dung co che luu cau hinh

Extension dung `chrome.storage.sync` de luu cac tuy chon cua nguoi dung. Cau hinh mac dinh gom:

```text
enabled: true
source: auto
target: vi
backendUrl: http://localhost:8080
subtitleEnabled: true
subtitleMode: bilingual
subtitlePosition: bottom
subtitleFontSize: 22
subtitleDelayMs: 0
subtitleOcrEnabled: true
glossary: ""
```

Khi nguoi dung thay doi tuy chon trong popup, extension luu lai ngay vao storage va gui message den content script de cap nhat phu de tren tab hien tai. Cach lam nay giup cau hinh duoc giu lai sau khi tat/mo trinh duyet.

### 3.4. Xay dung background service worker

`background.js` dong vai tro trung gian giua extension va backend. Content script va popup khong goi API tuy tien theo tung noi dung rieng le, ma gui message ve background service worker. Background xu ly cac message chinh:

- `HEALTH_CHECK`: goi `/api/health`.
- `GET_LANGUAGES`: goi `/api/languages`.
- `TRANSLATE_TEXT`: goi `/api/translate`.
- `CAPTURE_VISIBLE_TAB`: chup anh tab hien tai de phuc vu OCR.
- `OCR_SUBTITLE_FRAME`: goi `/api/subtitles/ocr`.
- `FETCH_TEXT_RESOURCE`: tai file phu de tu URL `.vtt`, `.srt`, `.ass` hoac tai nguyen lien quan.

Trong background cung co co che cache ket qua dich bang `chrome.storage.local`. Cache key duoc tao tu backend URL, ngon ngu nguon, ngon ngu dich, context va noi dung can dich. Nhờ do, cac doan text trung lap khong can goi backend lai nhieu lan.

### 3.5. Xay dung content script tren trang web

`content.js` la phan lon nhat cua extension, chay truc tiep trong trang web de thao tac voi DOM. Cac nhiem vu chinh cua content script gom:

- Lang nghe thao tac boi den van ban.
- Hien nut dich noi gan vung text duoc chon.
- Hien tooltip ket qua dich.
- Chen ban dich vao trang khi dich toan trang.
- Khoi phuc noi dung ban dau khi nguoi dung xoa ban dich.
- Tim video tren trang.
- Doc phu de tu text track, DOM subtitle, file subtitle hoac OCR.
- Hien overlay phu de song ngu.
- Theo doi thay doi kich thuoc, scroll va fullscreen de can lai vi tri overlay.
- Ghi nhan phu de da dich de export thanh file `.srt`.

Content script co cac bo loc de tranh dich nham nhung vung khong nen dich nhu `script`, `style`, `code`, `pre`, `input`, `textarea`, `svg`, `canvas` va cac phan UI cua chinh extension.

### 3.6. Xay dung luong dich selection

Luong dich text duoc boi den duoc xay theo cac buoc:

1. Nguoi dung boi den text tren trang.
2. Content script bat su kien `mouseup`, `keyup` va `selectionchange`.
3. Neu co text hop le, extension hien nut `Translate` gan vung chon.
4. Khi bam nut, content script gui text va context sang background.
5. Background goi backend `/api/translate`.
6. Ket qua duoc hien trong tooltip kem nut copy, retry va close.

Phan context duoc lay tu title trang, URL va mot phan text gan khu vuc nguoi dung dang chon, giup ban dich tu nhien va dung ngu canh hon.

### 3.7. Xay dung luong dich toan trang

Voi chuc nang dich toan trang, content script quet cac noi dung co kha nang doc duoc trong DOM. He thong khong dich ca HTML truc tiep ma tach tung text node va mot so thuoc tinh can dich. Cach nay giup han che lam hong cau truc trang.

Nhung noi dung duoc xu ly gom:

- Text node hop le.
- Thuoc tinh `placeholder`, `title`, `aria-label`, `alt`.
- Gia tri input dang nut.
- Noi dung trong shadow DOM co the truy cap.

Trong qua trinh dich, extension cap nhat trang thai gom `total`, `processed`, `translated`, `failed`, `running` va `lastError`. Popup doc trang thai nay dinh ky de hien tien do cho nguoi dung.

### 3.8. Xay dung luong phu de video

Phan phu de video duoc xay de tu dong tim nguon phu de theo thu tu uu tien:

1. HTML5 text tracks cua the video.
2. DOM subtitle overlay cua cac video player pho bien.
3. File phu de `.vtt`, `.srt`, `.ass`.
4. File playlist `.m3u8` co khai bao subtitle.
5. OCR vung phu de neu khong tim thay text subtitle.

Sau khi co text phu de, extension gui noi dung sang backend de dich va hien ket qua tren overlay rieng. Overlay nay co the hien ban goc, ban dich hoac ca hai tuy theo cau hinh trong popup.

### 3.9. Xay dung OCR fallback

OCR fallback duoc xay cho truong hop phu de nam san trong khung hinh video, khong co text track hay file phu de. Luong xu ly gom:

1. Tam an overlay cua extension de tranh chup nham ban dich.
2. Dung `chrome.tabs.captureVisibleTab` chup anh tab hien tai.
3. Xac dinh toa do video trong viewport.
4. Cat vung anh co kha nang chua phu de.
5. Gui anh dang data URL den backend `/api/subtitles/ocr`.
6. Backend doc text bang Tesseract va dich text do.
7. Extension hien ket qua tren subtitle overlay.

Phan nay co cooldown de tranh goi OCR lien tuc qua nhieu lan trong thoi gian ngan.

### 3.10. Xay dung export subtitle

Extension ghi nhan cac cau phu de da dich trong qua trinh xem video, gom thoi gian bat dau, thoi gian ket thuc, text goc va ban dich. Khi nguoi dung bam `Export subtitles`, extension tao noi dung file `.srt` va tai xuong tu trinh duyet.

Voi cac file phu de co cau truc cue ro rang, extension con ho tro `Pre-translate subtitles` de dich truoc nhieu cue va luu vao cache, giup khi xem video phu de hien nhanh hon.

### 3.11. Xay dung debug va thong bao loi

Extension co cac co che ho tro debug:

- Health status trong popup de biet backend dang chay hay khong.
- Toast tren trang de bao tien do dich.
- Bang `Subtitle debug` de xem video, nguon phu de, so cue, OCR cooldown va loi gan nhat.
- Xu ly timeout khi goi backend.
- Hien thong bao ro khi backend loi, request timeout hoac khong tim thay noi dung can dich.

Phan nay giup qua trinh kiem thu va sua loi de hon, dac biet voi tinh nang phu de vi moi trang video co cau truc player khac nhau.

## 4. Chuc nang cua extension

### 4.1. Dich van ban duoc boi den

Nguoi dung co the boi den mot doan van ban tren trang web. Extension se hien nut noi `Translate` gan vung duoc chon. Khi bam nut, extension gui van ban, ngon ngu nguon, ngon ngu dich va ngu canh trang hien tai den backend.

Ket qua dich duoc hien trong tooltip ngay tren trang. Tooltip co cac thao tac:

- Xem ban dich.
- Sao chep ban dich.
- Thu lai neu yeu cau dich bi loi.
- Dong tooltip.

Chuc nang nay giup nguoi dung dich nhanh tung cum hoac tung doan ma khong can roi khoi trang web.

### 4.2. Dich toan bo trang hien tai

Tu popup, nguoi dung co the bam `Translate current page`. Content script se quet cac noi dung co kha nang doc duoc trong trang, bao gom:

- Text node trong cac phan noi dung.
- Mot so thuoc tinh nhu `placeholder`, `title`, `aria-label`, `alt`.
- Gia tri cua mot so input dang button/submit/reset.
- Noi dung trong shadow DOM neu co the truy cap.

Sau khi dich, extension chen ban dich vao trang va cap nhat tien do trong popup, gom tong so muc, so muc da xu ly, so muc dich thanh cong va so muc loi. Nguoi dung co the dung `Clear translations` de xoa cac ban dich da chen va khoi phuc noi dung ban dau.

### 4.3. Dich phu de phim/video

Extension co che do `Movie subtitles` de hien phu de song ngu tren video. Nguoi dung co the cau hinh:

- Bat/tat dich phu de.
- Che do hien thi: ban goc + ban dich, chi ban dich, hoac chi ban goc.
- Vi tri overlay: tren hoac duoi video.
- Co chu phu de.
- Do tre phu de theo mili giay.
- Bat/tat OCR fallback.

Extension co gang lay phu de tu nhieu nguon:

- HTML5 text tracks.
- Cac subtitle DOM overlay pho bien tren trinh phat video.
- File phu de nhu `.vtt`, `.srt`, `.ass`.
- Playlist `.m3u8` co khai bao phu de.
- OCR vung phu de tren video khi khong tim thay nguon phu de truc tiep.

Ban dich phu de duoc hien bang overlay rieng, tranh sua truc tiep player goc. Extension cung co nut bat/tat nhanh tren video va cac phim tat ho tro dieu chinh:

- `Alt + Shift + S`: bat/tat phu de.
- `Alt + Shift + +`: tang co chu.
- `Alt + Shift + -`: giam co chu.
- `Alt + Shift + ]`: tang delay.
- `Alt + Shift + [`: giam delay.

### 4.4. Pre-translate va export phu de

Neu extension doc duoc file phu de co cau truc cue, nguoi dung co the dung `Pre-translate subtitles` de dich truoc cac cau phu de. Cac cau da dich duoc cache trong extension de giam so lan goi backend.

Chuc nang `Export subtitles` tao file `.srt` gom phu de goc va ban dich da ghi nhan trong qua trinh xem. Ten file duoc tao dua tren title cua trang.

### 4.5. OCR fallback cho phu de

Khi video dung phu de "burned-in" hoac player khong cung cap text track, extension co the chup vung hien thi phu de tren tab hien tai, cat vung anh lien quan den video va gui anh len backend qua API OCR.

Backend dung Tesseract de doc chu trong anh, sau do tiep tuc gui text vua doc duoc qua service dich. Chuc nang nay giup extension ho tro them cac truong hop khong co file phu de rieng.

### 4.6. Cau hinh ngon ngu va glossary

Popup cho phep nguoi dung chon ngon ngu nguon va ngon ngu dich. Danh sach ngon ngu duoc lay tu backend qua API `/api/languages`. Neu backend khong san sang, extension co danh sach ngon ngu fallback co san.

Extension cung ho tro `Glossary`, cho phep nguoi dung khai bao cac cap thuat ngu can giu dung khi dich, vi du:

```text
Iron Man = Nguoi Sat
Stark Industries = Tap doan Stark
```

Glossary duoc dua vao context gui cho backend de nha cung cap dich uu tien su dung dung cach dich da chi dinh.

### 4.7. Kiem tra trang thai backend

Khi mo popup, extension goi `/api/health` de kiem tra backend co san sang hay khong. Trang thai duoc hien truc tiep trong popup, giup nguoi dung biet loi nam o extension, backend hay dich vu dich.

Popup cung cho phep thay doi `Backend API URL`, vi du:

```text
http://localhost:8080
```

hoac URL backend da deploy.

### 4.8. Debug phu de

Popup co khu vuc `Subtitle debug` hien cac thong tin chan doan:

- Co tim thay video hay khong.
- Nguon phu de dang dung.
- URL file phu de neu co.
- So cue da doc.
- So phu de da export.
- Tien do pre-translate.
- Trang thai OCR.
- Text phu de gan nhat.
- Loi gan nhat neu co.

Phan nay giup kiem tra nhanh vi sao phu de chua hien, OCR chua chay hoac file phu de chua duoc doc.

## 5. Luong hoat dong chinh

### 5.1. Luong dich van ban

1. Nguoi dung boi den text tren trang.
2. `content.js` hien nut dich noi.
3. Khi nguoi dung bam nut, `content.js` gui message `TRANSLATE_TEXT` den `background.js`.
4. `background.js` goi `POST /api/translate` cua backend.
5. Backend chon provider dich phu hop va tra ve ket qua.
6. Extension hien ket qua trong tooltip tren trang.

### 5.2. Luong dich trang

1. Nguoi dung bam `Translate current page` trong popup.
2. `popup.js` gui message `TRANSLATE_PAGE` den active tab.
3. `content.js` quet cac node va thuoc tinh co the dich.
4. Tung noi dung duoc gui qua `background.js` den backend.
5. Extension chen ban dich vao trang va cap nhat tien do.
6. Nguoi dung co the xoa ket qua bang `Clear translations`.

### 5.3. Luong dich phu de

1. Extension tim video phu hop tren trang.
2. Content script uu tien doc text track/file phu de/DOM subtitle.
3. Neu khong co nguon text, extension co the dung OCR fallback.
4. Text phu de duoc gui den backend de dich.
5. Ban dich duoc hien tren overlay rieng, dong bo theo thoi gian video.
6. Cac ket qua co the duoc cache, pre-translate hoac export ra file `.srt`.

## 6. API backend dang su dung

Backend cung cap cac endpoint chinh:

```text
GET  /api/health
GET  /api/languages
POST /api/translate
POST /api/subtitles/ocr
POST /api/speech/transcribe
```

Extension hien tai su dung truc tiep cac API:

- `/api/health`: kiem tra trang thai backend.
- `/api/languages`: lay danh sach ngon ngu.
- `/api/translate`: dich text, dich trang va dich phu de.
- `/api/subtitles/ocr`: doc va dich phu de tu anh chup vung video.

API `/api/speech/transcribe` da duoc backend xay dung de ho tro nhan dien giong noi bang Whisper, co the dung cho cac tinh nang sau nay lien quan den am thanh/video.

## 7. Cong nghe su dung

### Frontend extension

- Chrome Extension Manifest V3.
- JavaScript thuan.
- HTML/CSS thuan.
- Chrome APIs: `storage`, `tabs`, message passing, `captureVisibleTab`.

### Backend

- Java 21.
- Spring Boot 3.
- Maven.
- REST API.
- Gemini API hoac LibreTranslate cho dich may.
- Tesseract cho OCR.
- Whisper cho speech-to-text neu duoc bat cau hinh.

## 8. Cach chay va kiem thu

### 8.1. Chay backend

Yeu cau Java 21 va Maven. Trong thu muc `backend/`, chay:

```bash
mvn spring-boot:run
```

Backend mac dinh chay tai:

```text
http://localhost:8080
```

Neu dung LibreTranslate local, can chay LibreTranslate tai:

```text
http://localhost:5000
```

Neu dung Gemini, nen cau hinh API key bang bien moi truong thay vi dua truc tiep vao file cau hinh.

### 8.2. Cai extension vao Chrome

1. Mo `chrome://extensions`.
2. Bat `Developer mode`.
3. Chon `Load unpacked`.
4. Chon thu muc `extension/`.
5. Mo popup extension va kiem tra `Backend API URL`.

### 8.3. Kiem thu chuc nang

Co the kiem thu theo cac kich ban:

- Boi den mot doan text tren trang web va bam nut `Translate`.
- Mo popup va bam `Translate current page`.
- Bam `Clear translations` de xoa ban dich da chen.
- Mo trang co video/phu de, bat `Movie subtitles` va kiem tra overlay song ngu.
- Dung `Pre-translate subtitles` voi video co file phu de.
- Dung `Export subtitles` sau khi xem video co phu de da dich.
- Tat backend va mo popup de kiem tra thong bao loi ket noi.

## 9. Danh gia ket qua

Extension da hoan thanh cac chuc nang cot loi cua mot cong cu dich noi dung trong trinh duyet:

- Dich nhanh van ban duoc chon.
- Dich noi dung trang web.
- Dich va hien thi phu de video dang song ngu.
- Ho tro file phu de, DOM subtitle va OCR fallback.
- Co popup cau hinh day du cho ngon ngu, backend, glossary va phu de.
- Co backend rieng de bao ve API key va linh hoat doi provider dich.
- Co cache ket qua dich tren extension de giam goi lai nhung noi dung trung lap.

Kien truc tach extension va backend giup he thong de mo rong, de thay doi nha cung cap dich va an toan hon so voi viec dua API key vao extension.

## 10. Han che hien tai

- Mot so trang streaming dung player bao ve, iframe phuc tap hoac subtitle render bang canvas co the khong doc duoc day du.
- OCR phu thuoc chat luong anh, kich thuoc chu, do tuong phan va ngon ngu Tesseract da cai.
- Dich toan trang theo tung node co the ton thoi gian voi trang dai.
- Chat luong dich phu thuoc provider dang cau hinh.
- Chuc nang speech-to-text da co backend endpoint nhung chua duoc tich hop thanh luong UI day du trong extension.

## 11. Huong phat trien tiep theo

- Them trang options rieng cho extension de cau hinh chi tiet hon.
- Them site adapter cho cac nen tang video pho bien.
- Toi uu batch translation de dich trang nhanh hon.
- Them hang doi va huy tac vu dich trang/phu de.
- Dong bo glossary theo tung domain hoac tung ngu canh.
- Tich hop speech-to-text vao extension de tao phu de tu am thanh khi video khong co subtitle.
- Cai thien bao mat cau hinh bang cach luon doc API key tu bien moi truong tren backend.
