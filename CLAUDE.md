# Macori – Trade show app (European Rotors 2026, 1–3 Dec 2026)

Installable web app (PWA) for an iPad at the Macori stand. English UI. Static files only, served by GitHub Pages
(`macori-315/macori-fires`, branch `main`, root). No build step.

## What it does
- Product catalogue: Bucket, Hydrokit, LEO System, Fire Tank, Backpacks, Sling Connector (photos, texts, technical tables, datasheet images, YouTube links).
- Catalogue (31 PDF pages as images in `img/catalogue/`, PDF in `files/`) opens from the bottom of the Products screen; datasheets and the catalogue can be sent with "Send / AirDrop" (Web Share API; PDFs in `files/`, cached by the service worker in the separate `macori-files` cache).
- Lead capture form: name, company, job title, email, phone, free-text interest, product checkboxes, lead level (hot / interested / curious).
- Business-card photo -> OCR (tesseract.js, bundled in `vendor/`) fills the form fields: `app.js` finds/straightens the card and runs adaptive OCR passes, `card.js` classifies the lines (multilingual patterns + layout). Benchmark in `tools/card-bench/`.
- Live card scanner (`scanner.js`): camera preview, 4 corners detected on screen (multi-threshold detector, works for dark cards on dark tables), auto-capture when the outline is steady, after the capture the frame is frozen and the 4 corners can be dragged (Retake / Use card), then the perspective-corrected card image is produced (like the iPhone Notes scanner); shutter button and "Use a photo" as fallbacks. Benchmark in `tools/scanner-bench/`.
- Company logo on every lead (list, contact page, form preview): taken from the e-mail domain (webmail ignored) via Google's favicon service, shown as a fixed-size square, initials when there is no good icon. It sends only the company domain, can be switched off in Settings ("Show company logos"), and the service worker keeps the icons for offline use.
- A lead can have several people (extra `people[]` with name/title/email/phone/card; same company): list, contact page, follow-up email to everyone, extra "Contact N" columns in the Excel.
- Leads list grouped by level, editable. The Total/Hot/Interested/Curious boxes are filters. "Group leads" merges separately-created leads into one (suggests leads with the same company; Undo banner). Follow-up email draft per lead (mailto, editable dialog with Copy). "Sent" is never automatic: after Open in Mail / Copy the app asks "Did you send the email?" when the user is back; "Mark as sent / not sent" buttons on the list and contact page.
- Excel export (`vendor/xlsx.full.min.js` = xlsx-js-style 1.2.0, a SheetJS fork with cell styles; patched to write frozen panes / hidden gridlines via `ws['!pane']`, `ws['!grid']`): sheets "All leads", "Hot", "Interested", "Curious" (Macori grey header, level colours, fixed widths, header in row 1 for `merge_leads.py`, columns "Send follow-up to" and "Follow-up subject") plus "Follow-up emails" with the full texts.
- After a card scan the lines read are shown as chips: tap one or more and choose Name / Job title / Company to fix wrong fields.
- OneDrive sync between devices (Microsoft Graph + MSAL, `vendor/msal-browser.min.js`): all devices signed in to the same OneDrive share the leads. Folder `OneDrive/European Rotors 2026/`: `leads-sync.json` (all leads + tombstones of deleted ones, photos replaced by `@key`), `cards/<key>.jpg` (card photos, uploaded once), and `Macori-leads-European-Rotors-2026.xlsx` (one Excel with all leads, rewritten after every change). Each lead has `updatedAt` (set in `saveLeads` → `stampLeads`); merge = newest `updatedAt` wins, a newer delete wins over an older edit. Sync runs on open, after each change (1.5 s), when the app returns to the foreground and every 40 s. Writes use `If-Match` (eTag) so devices never overwrite each other; offline changes sync later. Every person signs in with their OWN Microsoft account (same tenant); the folder is shared with them and is found via their OneDrive (shortcut) or "Shared with me"/search and addressed by `drives/<id>/items/<id>` (`odBase`). Needs `onedrive.clientId` in `data.js` (SPA redirect URI = `https://macori-315.github.io/macori-fires/`; delegated scopes Files.ReadWrite.All, User.Read). Test hook: `window.__odTest = true` skips the Microsoft sign-in (used with mocked Graph routes).
- Offline: `sw.js` precaches the app, vendor files and images. **Bump `V` in `sw.js` on every change and add new
  image/file paths to its precache list**, otherwise iPads keep the old version.

## Tools
- `tools/merge_leads.py` (+ `tools/LEEME-merge.md`): legacy, only for old per-device Excel files (`...-<device>.xlsx`); no longer needed now that devices sync.

## Files
- `card.js` – business-card OCR lines -> fields (pure, also runs in Node for tests).
- `scanner.js` – live camera card scanner (`CardScanner.open/detectQuad/warp`). Test with Chromium flags `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=card.y4m`.
- `index.html`, `styles.css`, `app.js` (all logic, hash routing: `#home`, `#products`, `#product-<id>`, `#lead`, `#lead-<id>`, `#leads`)
- `data.js` – all product content (`window.MACORI`) plus event name, contact data, OneDrive config. Edit content here.
- `img/` logos and icons; `img/products/<id>/NN.jpg` photos; `img/docs/datasheet-*.jpg` datasheets shown in an in-app viewer (no PDF redirect).
- `vendor/` third-party libraries (do not edit).

## Design language
- Apple-like and quiet, with Macori grey (#323e46) and red (#ea0029) only as accents: light type weights, sentence case (no forced uppercase), rounded corners, translucent top bar, glass buttons on the home screen, iOS-style segmented tabs. No red side/underline stripes on buttons or banners, no decorative icons.
- The last block of `styles.css` ("Apple pass" + "phone refinements") is the current look and overrides older rules above it.

## Rules from the client
- Brand: white, grey RGB 50,62,70 (#323e46), red RGB 234,0,41 (#ea0029). Logo variants in `img/logo-*.png` (white text on dark backgrounds, grey text on white).
- **If data conflicts between sources, www.macori.tech wins** (e.g. LEO engine power 27 kW, Bucket weights from the website).
- Attachments (datasheets) must open inside the app as an overlay, never navigate away.
- Product pages end with a "Register interest in …" button; the home page shows product photos.
- Do not show the flyers (they were only reference material).

## Open items
- **Sling Connector**: page built from the datasheet (Connector SM-Series) plus 18 product photos (`img/products/sling/`; 06–12 are phone photos retouched to a white studio look). Datasheet image corrected: Dimension (D) now reads "0,98 in" (the supplied PDF said "lbs").
- Backpacks: website texts/photos plus datasheets (Fire Hawk Standard/XL, Castor, Yak, Rhino) as images in `img/docs/`.
- BK25 diameter (1496 mm) equals BK16 in the supplied datasheet – possible typo, unconfirmed.
- OneDrive: client ID and tenant (authority) are set in `data.js`; tenant 1c35f031-… set; waiting for the admin to grant the API permissions (Files.ReadWrite.All, User.Read – .All because the folder is shared) in Entra, then test sign-in on a real device. Token lasts ~24 h, user must sign in again once a day (Settings).
- Everything still needs testing on the real iPad (camera, OCR with real cards, offline, install to home screen, OneDrive).
- Videos are YouTube embeds and need internet.

## Testing
Serve the folder with any static server (e.g. `python3 -m http.server`) and test with Playwright (Chromium). Use `serviceWorkers: 'block'` while testing.
