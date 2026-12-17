# Cardflow setup and scanning guide

For a quick start, see the [project overview](README.md) or [open Cardflow](https://siva-sub.github.io/cardflow/).

## Publish on GitHub Pages

- **Prebuilt site**: unpack the site archive and put its **contents** at the root of a Pages branch. `index.html` must be at the root, not inside another zip or folder. In **Settings → Pages** choose **Deploy from a branch**, select that branch and `/ (root)`, then save.
- **Source project**: put the contents of this project in a repository, including `.github/workflows/pages.yml` and `models`. Choose **Settings → Pages → GitHub Actions**, then push to `main` or run **Publish Cardflow**. Only `dist` is uploaded. No build-time connection to Hugging Face or Kaggle is needed.
- Open `https://YOUR-ACCOUNT.github.io/YOUR-REPO/` and wait for **Offline ready**. Relative URLs support project subdirectories. A local file opened by double-clicking does not support the service worker or camera. Use HTTPS or localhost. Prefer an origin you control without other untrusted apps on it; different Pages projects on one host share a browser origin.

### Install on a phone

Open the hosted URL directly in a current browser, not an embedded chat preview. On Android, use **Install app** or the Chrome menu. On iPhone, use Safari → Share → Add to Home Screen. Open the installed copy online once and wait for **Offline ready**. iOS may give the installed copy a separate data store. Install before collecting cards.

## Scan

1. **How to scan** opens a skippable animated guide. **Try a sample card** reads a fictional card with a real QR code and saves it to the current session. You can delete the sample from Review.
2. Tap **Start camera** once, allow access, and leave **Auto capture** on. Hold the phone still long enough for the green outline (three or more consistent frames, roughly a third of a second on a fast device). Change cards when **Saved** appears. The OCR queue continues separately and resumes after reload. A screen wake lock is requested if available. Switching apps or tabs stops the camera.
3. Leave a gap between cards and look for **one green outline per card**. For a tight arrangement, tap **Layout** and choose **Side by side**, **Stacked**, or **Four cards**. **One card** uses the whole frame. In **Custom grid**, use + and − to match the preview to the sheet, then apply it. A grid cuts the entire image into equal cells, so keep one card in each cell and unrelated text outside. The layout applies to the camera and to uploaded photos. Choose **Auto detect** again for loose cards. Uploads accept browser-supported images, not PDFs.
4. The fallback shutter captures detected regions, or the entire visible frame if none is found in Auto layout. If two cards have almost identical artwork, briefly remove the first before presenting the second. Avoid glare, motion blur, low contrast and very small print. Fast continuous motion is not a substitute for a readable frame.
5. Tap a scan to compare details against the stored crop, OCR text and decoded QR data. **Crop & rotate** allows four-corner touch adjustment, rotation and re-reading. The corrected crop replaces the old one. Save any edits first. Cropped-out pixels cannot be restored. A planar perspective transform corrects a flat card at an angle, not a bent sheet or lens distortion. QR links are never automatically followed.

## Two-sided cards

Choose **Front & back** on the idle scanner, then **Scan front** or **Upload front**. Show one card at a time. With auto capture on, wait for the front preview and flip the card. For a plain back without a detectable border, tap the shutter or upload the back. Check both previews, then **Save both sides**. Nothing is added to the session until you confirm. To pair an existing scan, open it and choose **+ Add back**.

One pair counts as one card. Switch between **Front** and **Back** to see each photo, QR codes and OCR text, adjust a crop or repeat recognition for that side. The contact combines phone numbers, email addresses and links. Your manual field changes take priority, then contact QR details, then the front for single-value fields. **Remove back** drops the reverse image and its suggestions, but keeps your edited contact fields. Deleting the card removes both images.

## Fix a field without retyping

If the right words appear in the OCR but the wrong field, open **Pick text**. Tap a highlighted line or select it in the list. Choose the field to replace, tap **Use text**, check the result and **Save**. Older scans may have only a text list. Recognition confidence measures the model’s reading of a line, not whether it belongs in that field.

When an identity card is recognized, Cardflow looks for a printed name label instead of guessing from large text. It does not verify identity. Always review the result. The stored photo, scan log and archive may still contain sensitive information, even when it is not in the contact fields. Delete sensitive scans when no longer needed.

## Visual field detection

When a business card is incomplete, Cardflow can use a small layout model to help separate the name, company and job title. It runs after capture, offline. To skip this extra work, turn off **Settings → Visual field detection**. To try the new extraction on a saved card, open **Original OCR text → Reread with current settings**. Manual edits stay in place.

The scan archive can include a `regions` array for each side that ran the detector. Each prediction has `field`, `confidence` and a pixel rectangle (`x`, `y`, `w`, `h`) relative to the corrected image. Predictions are suggestions, not verified contact fields.

## Languages

**Settings → Printed text → Auto** checks lines for Latin text, Simplified Chinese and Korean without requiring a language selection. A card can contain multiple scripts. Choose **Korean + Latin** or **Chinese + Latin** to limit the extra reader, or **Latin only** for the fastest option. Review → Original OCR text shows which scripts were found. Use **Reread with current settings** there after changing a setting; saved edits are kept. Script recognition does not translate names or set a phone country.

Traditional Chinese characters have limited coverage. Japanese, other writing systems, vertical typesetting, complex logos and handwriting are not supported reliably. A QR code may carry other scripts. Always check names and contact details against the image.

## QR contacts

Point the camera at a printed vCard or MECARD code, or upload a screenshot. If the code is inside a larger card, the scanner reads both. If you see no outline for a code on its own, fill the frame and choose **One card**.

In **Review card**, **Save QR contact (.vcf)** exports just the supported fields from that code. **Export → Phone contacts** includes printed details and your edits as well. Original QR data stays available in Review and the scan archive. A URL is not a vCard: the app never follows it to fetch a contact.

Cardflow reads common vCard 2.1, 3.0 and 4.0 fields and writes vCard 3.0. Quoted-printable input assumes UTF-8. One QR payload is treated as one contact. Custom fields, embedded files and photos are not copied to regenerated vCards.

## Sessions and outputs

Use the pencil to name a batch and **New session** to start the next one. Sessions persist locally, including images, and can be resumed, renamed, exported or deleted. Contacts searches across sessions. Matching scans are grouped for export without deleting the source records: personal email, normalized name plus phone, name plus common shared mailbox, or matching QR-only records. A name or company number alone is insufficient. Correct wrong matches by editing the source fields. Newer edits take precedence for single-valued fields; distinct email, phone and website values are retained. Settings can supply a default country for local numbers. No region is assumed by default.

| Output | Use | Contents |
| --- | --- | --- |
| VCF | Phone or desktop address book | vCard 3.0, one per grouped contact; UTF-8 folded lines |
| CSV | Spreadsheet or CRM | Contact fields, QR payloads, sessions and timestamps; formula-like values, including `+` phone numbers, have a protective apostrophe |
| Follow-up tracker | Sales or event follow-up | One CSV row per contact, including notes and blank columns for owner, next step, date and status |
| Email list | Contact people who opted in | Copy unique addresses for Bcc or save them one per line as TXT. Nothing is sent automatically. |
| Printable directory | Team handoff or contact sheet | Use the system print dialog to print or save as PDF where available. Optional QR codes share the displayed contact details, not notes, raw text or scans. |
| Scan log | Check what was actually scanned | Chronological CSV with a row per scan, including repeats, the group number, original OCR, QR type and contents |
| JSON | Integration or archival copy | Grouped fields, individual sources, raw text, QR data, session metadata and JPEG data URLs. No in-app restore function. Export large collections in batches. |

Export one scan from Review, the current batch, a past session, a matching group, or the contact search results. Clicking the review image downloads the JPEG. Exports contain personal information; handle them accordingly. Data is local to the browser profile, not end-to-end encrypted or synced. Clearing site data, uninstalling or browser eviction may remove it. Export important contacts regularly.

For new scans the JSON source includes `lines` with `text`, OCR `confidence` and a rectangle (`x`, `y`, `w`, `h`) in pixels from the top left of the corrected image. A pair keeps its front JPEG in `image`, back JPEG in `back.image`, and side-specific lines and codes in `front` and `back`. A scan log row has separate columns for front and back OCR.

## Development

Node 24 and npm are used for builds. To render the multilingual test cards, install DejaVu Sans and WenQuanYi Zen Hei (`fonts-dejavu-core` and `fonts-wqy-zenhei` on Debian). Test dependencies are not part of the published site.

```sh
npm ci
npm run dev                     # localhost:4173, source watch; no offline caching
npm run build                   # static dist/ for HTTPS hosting
python3 -m http.server 8080 --directory dist --bind 127.0.0.1
```

```sh
npm test
npx playwright install chromium --only-shell
npm run test:browser            # includes a production rebuild and real WASM recognition
node tests/deployment.js        # test the local dist/ in a simulated Pages subdirectory
node tests/deployment.js https://siva-sub.github.io/cardflow/  # test the public site
```

The deployment check uses a fresh Chromium profile and fictional contacts. It verifies the manifest and offline cache, disconnects the browser, scans the sample and two cards on a printed page, exports a JSON archive and checks the saved contacts after reload. Supply your own Pages URL with its trailing slash to test a fork.

Use a recent browser with IndexedDB, module workers, WebAssembly SIMD, OffscreenCanvas 2D, and createImageBitmap. The production service worker versions its cache from file contents. Close old tabs to let an update activate. The site is about 22 MB uncompressed, primarily the ONNX Runtime binary. The three Indra model files total **472,800 bytes**, plus 20,799 bytes of metadata. The compressed Chinese and Korean weights together add 4.89 MB plus their dictionaries. Model files, QR runtime, icons and font are all packaged locally.

## Model & validation

See [EVALUATION.md](EVALUATION.md) for data provenance, measured limitations, model links and retraining instructions. Model and component notices are included in the built site under Settings.
