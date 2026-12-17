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
3. For several cards, lay them flat with gaps, keep every corner in view and check for **one green outline per card**. The scanner looks for separate paper regions and rejects intersecting crops and dense pages. A sheet beneath the cards can still confuse it. Move closer or choose **Layout** and specify rows and columns for regular sheets. In grid mode align one card inside each cell; cells are cut independently, not semantically segmented. Avoid unrelated text inside a cell. Upload multiple JPG/PNG or browser-supported images the same way. The input is images, not PDFs.
4. The fallback shutter captures detected regions, or the entire visible frame if none is found in Auto layout. If two cards have almost identical artwork, briefly remove the first before presenting the second. Avoid glare, motion blur, low contrast and very small print. Fast continuous motion is not a substitute for a readable frame.
5. Tap a scan to compare details against the stored crop, OCR text and decoded QR data. **Crop & rotate** allows four-corner touch adjustment, rotation and re-reading. The corrected crop replaces the old one. Save any edits first. Cropped-out pixels cannot be restored. A planar perspective transform corrects a flat card at an angle, not a bent sheet or lens distortion. QR links are never automatically followed.

## Languages

**Settings → Printed text → Auto** checks lines for Latin text, Simplified Chinese and Korean without requiring a language selection. A card can contain multiple scripts. Choose **Korean + Latin** or **Chinese + Latin** to limit the extra reader, or **Latin only** for the fastest option. Review → Original OCR text shows which scripts were found. Use **Reread with current settings** there after changing a setting; saved edits are kept. Script recognition does not translate names or set a phone country.

Traditional Chinese characters have limited coverage. Japanese, other writing systems, vertical typesetting, complex logos and handwriting are not supported reliably. A QR code may carry other scripts. Always check names and contact details against the image.

## Sessions and outputs

Use the pencil to name a batch and **New session** to start the next one. Sessions persist locally, including images, and can be resumed, renamed, exported or deleted. Contacts searches across sessions. Matching scans are grouped for export without deleting the source records: personal email, normalized name plus phone, name plus common shared mailbox, or matching QR-only records. A name or company number alone is insufficient. Correct wrong matches by editing the source fields. Newer edits take precedence for single-valued fields; distinct email, phone and website values are retained. Settings can supply a default country for local numbers. No region is assumed by default.

| Output | Use | Contents |
| --- | --- | --- |
| VCF | Phone or desktop address book | vCard 3.0, one per grouped contact; UTF-8 folded lines |
| CSV | Spreadsheet or CRM | Contact fields, QR payloads, sessions and timestamps; formula-like values, including `+` phone numbers, have a protective apostrophe |
| JSON | Integration or archival copy | Grouped fields, individual sources, raw text, QR data, session metadata and JPEG data URLs. No in-app restore function. Export large collections in batches. |

Export one scan from Review, the current batch, a past session, a matching group, or the contact search results. Clicking the review image downloads the JPEG. Exports contain personal information; handle them accordingly. Data is local to the browser profile, not end-to-end encrypted or synced. Clearing site data, uninstalling or browser eviction may remove it. Export important contacts regularly.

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
