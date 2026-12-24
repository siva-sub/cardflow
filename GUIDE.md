# Cardflow setup and scanning guide

For a quick start, visit [Cardflow: free business card scanner](https://cardflow.work/), [install the web app for offline use](https://cardflow.work/guides/install-cardflow/) or [open the scanner](https://app.cardflow.work/).

## Publish on GitHub Pages

- **Prebuilt site**: unpack the site archive and put its **contents** at the root of a Pages branch. `index.html` must be at the root, not inside another zip or folder. In **Settings → Pages** choose **Deploy from a branch**, select that branch and `/ (root)`, then save.
- **Source project**: put the contents of this project in a repository, including `.github/workflows/pages.yml` and `models`. Choose **Settings → Pages → GitHub Actions**, then push to `main` or run **Publish Cardflow**. Only `dist` is uploaded. No build-time connection to Hugging Face or Kaggle is needed.
- Open `https://YOUR-ACCOUNT.github.io/YOUR-REPO/` and wait for **Offline ready**. Relative URLs support project subdirectories. A local file opened by double-clicking does not support the service worker or camera. Use HTTPS or localhost. Prefer an origin you control without other untrusted apps on it; different Pages projects on one host share a browser origin.

### Install on a phone

Open the hosted URL directly in a current browser, not an embedded chat preview. On Android, tap **Install app** when offered, or use the Chrome menu. **Not now** hides the header invitation for 30 days. On iPhone, use Safari → Share → Add to Home Screen. In **Settings**, tap **Add to Home Screen** for instructions or **Already added** to hide them in Safari. Open the installed copy online once and wait for **Offline ready**. iOS may give the installed copy a separate data store. Install before collecting cards.

### Update an existing installation

Open the same installed app or browser profile online. Versions before 1.5 have no update banner: give the browser time to fetch the new build, then close and reopen Cardflow or reload the tab. Check the version in **Settings**. Do not clear site data to force an upgrade. That deletes scans.

From 1.5, Cardflow checks at startup, on reconnect and periodically while visible. **Settings → Check for updates** runs a check on demand. You can finish any open work before tapping **Reload now**. The browser downloads the new version in the background and uses the previous one if a file fails verification. If the connection drops, reconnect and try again.

## Scan

To scan saved photos, open the **Scanner** tab. Choose a layout first if you need one. It applies to the whole batch.

- On a phone, tap **Add photos** and select one or more images from your photo library or files.
- On a computer, choose **Add photos** or drag and drop one or more image files anywhere on the **Scanner** tab. Close any open dialog first.

Use images your browser can open, not PDFs.

1. **How to scan** opens a skippable animated guide. **Try a sample card** reads a fictional card with a real QR code and saves it to the current session. You can delete the sample from Review.
2. Tap **Start camera** once, allow access, and leave **Auto capture** on. Hold the phone still long enough for the green outline (a couple of consistent frames). On a dense pile, give the model a moment; it captures every card it can separate in one pass. Change cards when **Saved** appears. The OCR queue continues separately and resumes after reload. A screen wake lock is requested if available. Switching apps or tabs stops the camera. Keep the card inside the visible viewfinder: the preview crops the camera stream to its shape.
3. Leave a gap between cards and look for **one green outline per card**. In **Auto detect**, overlapping cards are outlined separately when the scanner can see their edges and are saved as separate contacts; **Layout → Overlap** reviews each crop first. For a tight arrangement, tap **Layout** and choose **Side by side**, **Stacked**, or **Four cards**. **One card** uses the whole frame. In **Custom grid**, use + and − to match the preview to the sheet, then apply it. A grid cuts the entire image into equal cells, so keep one card in each cell and unrelated text outside. Choose **Auto detect** again for loose cards.
4. The fallback shutter captures detected regions, or the entire visible frame if none is found in Auto layout. If two cards have almost identical artwork, briefly remove the first before presenting the second. Avoid glare, motion blur, low contrast and very small print. Fast continuous motion is not a substitute for a readable frame.
5. Tap a scan to compare details against the stored crop, OCR text and decoded QR data. **Crop & rotate** adjusts the four corners, rotation and re-reading. For scans made by this version it shows the full original photo or camera frame with the current card region marked, so corners can be dragged outward to recover a clipped edge or missed print; **Whole photo** selects the full frame. Older scans show the saved crop and can load the original photo once. The corrected crop replaces the old one; saved field edits are kept. A planar perspective transform corrects a flat card at an angle, not a bent sheet or lens distortion. QR links are never automatically followed.

## Check a batch

Tap **Check cards** in the current session or open a saved session. Each scan starts in **To check**. Compare the photo with the name, company, email and other fields. Zoom in for small print or choose **Show back** on a two-sided scan.

- **Swipe right → Correct** when the details match.
- **Swipe left → Review** when anything is wrong, missing or uncertain. Neither direction deletes a scan. You can use the buttons instead of swiping. **Undo** reverses the last decision while checking.
- Tap a card in **Review** to edit it. **Save & next** marks it correct and opens the next card. **Cancel** keeps it in Review. Tap an item in **Correct** to send it back for another look.

The lists are saved per session, even offline. Each side of a paired scan shares one decision. **Export correct cards** includes only confirmed scans. The usual session **Export** still covers the entire batch.

## Overlapping cards

**Auto detect** finds the cards it can separate, including overlapping cards, and saves each one. For a pile of cards, upload a photo or hold the camera steady: the app uses contrast and tiled views to look for cards the first pass missed.

Choose **Layout → Overlap** when you want to review each crop before saving. Add photos or tap the shutter; the scanner shows one crop per detected card and waits for you to confirm. Tap a crop to include it. Nothing is selected by default. Only the selected crops go to OCR and QR reading when you tap **Save**. For a batch of photos, you can skip a photo or close the review to cancel the rest. Earlier saves stay in your session.

The scanner keeps each selected crop and, for scans made by this version, the fitted original photo or camera frame for later recropping. The original frame is never exported and is deleted with the last scan that uses it. White areas can be parts of the card that were covered. If a name, number or QR code is hidden, move the cards apart and scan again. Switch back to **Layout → Auto detect** for hands-free capture.

## Two-sided cards

Choose **Front & back** on the idle scanner, then **Scan front** or **Upload front**. Show one card at a time. With auto capture on, wait for the front preview and flip the card. For a plain back without a detectable border, tap the shutter or upload the back. Check both previews, then **Save both sides**. Nothing is added to the session until you confirm. To pair an existing scan, open it and choose **+ Add back**. A small on-device image classifier adds a likely front or back side hint in Review; treat it as a suggestion and check the image.

One pair counts as one card. Switch between **Front** and **Back** to see each photo, QR codes and OCR text, adjust a crop or repeat recognition for that side. The contact combines phone numbers, email addresses and links. Your manual field changes take priority, then contact QR details, then the front for single-value fields. **Remove back** drops the reverse image and its suggestions, but keeps your edited contact fields. Deleting the card removes both images.

## Fix a field without retyping

If the right words appear in the OCR but the wrong field, open **Pick text**. Tap a highlighted line or select it in the list. Choose the field to replace, tap **Use text**, check the result and **Save**. Older scans may have only a text list. Recognition confidence measures the model’s reading of a line, not whether it belongs in that field.

When an identity card is recognized, Cardflow looks for a printed name label instead of guessing from large text. It does not verify identity. Always review the result. The stored photo, scan log and archive may still contain sensitive information, even when it is not in the contact fields. Delete sensitive scans when no longer needed.

## Visual field detection

When a business card is incomplete, Cardflow can use a small layout model to help separate the name, company and job title. It runs after capture, offline. To skip this extra work, turn off **Settings → Visual field detection**. To try the new extraction on a saved card, choose **Redo OCR** in Review. Automatic fields are refreshed and manual edits stay in place; if there are manual edits you can choose **Keep edits** or **Replace all fields**.

The scan archive can include a `regions` array for each side that ran the detector. Each prediction has `field`, `confidence` and a pixel rectangle (`x`, `y`, `w`, `h`) relative to the corrected image. Predictions are suggestions, not verified contact fields.

## Languages

**Settings → Printed text → Auto** checks lines for Latin text, Simplified Chinese, Japanese and Korean without requiring a language selection. A card can contain multiple scripts. Choose **Japanese + Latin**, **Korean + Latin** or **Chinese + Latin** to limit the extra reader, or **Latin only** for the fastest option. Review → Original OCR text shows which scripts were found. Use **Redo OCR** after changing a setting; saved edits are kept, or choose **Replace all fields** in the prompt. Script recognition does not translate names or set a phone country.

Traditional Chinese characters have limited coverage. Japanese is read for horizontal print; other writing systems, vertical typesetting, complex logos and handwriting are not supported reliably. A QR code may carry other scripts. Always check names and contact details against the image.

## QR contacts

Point the camera at a printed vCard or MECARD code, or choose **Add photos** and select a screenshot. If the code is inside a larger card, the scanner reads both. If you see no outline for a code on its own, fill the frame and choose **One card**.

In **Review card**, **Save QR contact (.vcf)** exports just the supported fields from that code. **Export → Phone contacts** includes printed details and your edits as well. Original QR data stays available in Review and the scan archive. A URL is not a vCard: the app never follows it to fetch a contact.

Cardflow reads common vCard 2.1, 3.0 and 4.0 fields and writes vCard 3.0. Quoted-printable input assumes UTF-8. One QR payload is treated as one contact. Custom fields, embedded files and photos are not copied to regenerated vCards.

## Sessions and outputs

Use the pencil to name a batch and **New session** to start the next one. Sessions persist locally, including images, and can be resumed, renamed, exported or deleted. Contacts searches across sessions. Matching scans are grouped for export without deleting the source records: matching personal email, a matching QR record, or a compatible name plus phone. Shared role mailboxes and office lines support a match only with a compatible name and other evidence; a name or company alone is insufficient. Name variants, initials and CJK/English aliases are recognized, while conflicting personal emails or employers block a match. Open a matching contact to see why the scans matched. Use **Not the same** beside a non-anchor scan to split a wrong match; the split survives reload and is stripped from archives. Open that scan in Review and choose **Allow matching again** to undo the split. A **Duplicate** or **Possible duplicate** tag marks a scan that looks like an earlier capture from the same session; this is a visual hint only, not a merge. Open the scan in Review and choose **Keep as separate scan** to clear it. Duplicate tags are stripped from exports; originals stay in place. Correct wrong matches by editing the source fields. Newer edits take precedence for single-valued fields; distinct email, phone and website values are retained. Settings can supply a default country for local numbers. No region is assumed by default.

| Output | Use | Contents |
| --- | --- | --- |
| VCF | Phone or desktop address book | vCard 3.0, one per grouped contact; UTF-8 folded lines |
| CSV | Spreadsheet or CRM | Contact fields, QR payloads, sessions and timestamps; formula-like values, including `+` phone numbers, have a protective apostrophe |
| CSV with photos | Keep a spreadsheet alongside card images | A ZIP containing `contacts.csv`, saved JPEGs and an offline `index.html` gallery. Extract it first and keep the `photos` folder next to the other files. |
| Follow-up tracker | Sales or event follow-up | One CSV row per contact, including notes and blank columns for owner, next step, date and status |
| Email list | Contact people who opted in | Copy unique addresses for Bcc or save them one per line as TXT. Nothing is sent automatically. |
| Printable directory | Team handoff or contact sheet | Use the system print dialog to print or save as PDF where available. Optional QR codes share the displayed contact details, not notes, raw text or scans. |
| Scan log | Check what was actually scanned | Chronological CSV with a row per scan, including repeats, the group number, original OCR, QR type and contents |
| JSON | Integration or archival copy | Grouped fields, individual sources, raw text, QR data, session metadata and JPEG data URLs. No in-app restore function. Export large collections in batches. |

Export one scan from Review, the current batch, a past session, a matching group, or the contact search results. Clicking the review image downloads the JPEG. Exports contain personal information; handle them accordingly. Data is local to the browser profile, not end-to-end encrypted or synced. Clearing site data, uninstalling or browser eviction may remove it. Export important contacts regularly.

For new scans the JSON source includes `lines` with `text`, OCR `confidence` and a rectangle (`x`, `y`, `w`, `h`) in pixels from the top left of the corrected image. A pair keeps its front JPEG in `image`, back JPEG in `back.image`, and side-specific lines and codes in `front` and `back`. A scan log row has separate columns for front and back OCR.

## Redo OCR and crop from the original

**Redo OCR** is a visible button in Review beside **Crop & rotate**, for the front and the back. It runs recognition again on the current image for that side without changing the crop or image. The row shows **Reading card…** while it works and refreshes the automatic fields, raw text and QR data when it finishes. It also works on a failed or empty scan.

If the scan has manual field edits, **Redo OCR** asks what to do:

- **Keep edits** refreshes the automatic fields and keeps the fields you edited.
- **Replace all fields** discards the manual edits and uses the fresh read.

Cancel leaves the scan untouched. Duplicate and matching decisions made in Review are kept.

**Crop & rotate** uses the full original photo or camera frame when it was retained, not the already-cropped card. The current card region is shown as a four-corner outline. Drag the dots onto the card edges; move them outward to recover a clipped edge or print outside the automatic crop. **Whole photo** selects the full frame, **Reset** returns to the previous crop region and rotation, and **Rotate** turns the result. **Apply & reread** straightens the selected region, replaces the card image, stores the new region for the next crop edit, and reads text and QR codes again. Saved field edits are kept.

Scans saved before 1.12 have no stored original. Their crop editor shows the saved crop with a note and **Choose original photo**; pick the original file once to edit from the full photo. The original is stored only when you choose **Apply & reread**. **Cancel** stores nothing.

Original photos and camera frames stay on this device. They are shared by cards from the same photo or frame, are not included in any export or archive, and are deleted with the last scan that uses them. Typical size is 0.4 to 1.4 MB per source. Deleting a scan or its session removes crops and any original no longer referenced.

## Select and delete several scans

1. Choose **Select** beside **Current session**, a saved session or **Contacts**. Rows show checkboxes and a toolbar shows the count.
2. Tick the scans you want, or use **Select all**; **Clear** removes the ticks and **Done** leaves selection mode.
3. Choose **Delete**. The confirmation shows how many scans or contacts will be removed and warns that photos and edits go from this device permanently. On **Contacts**, deleting a contact removes every scan in that group.
4. Confirm **Delete**. Selection closes and the rows disappear; matches and duplicate tags update, and a removed duplicate original promotes the earliest remaining copy.

You can delete a scan that is still being read. The read finishes in the background and cannot put the scan back. Selection is per view; changing tab, session or search leaves selection mode. There is no undo after confirmation.

## Cards with logos, compact address blocks and OCR email slips

A card read can be corrected in Review, and the automatic read now handles several common low-resolution patterns:

- A symbol-only logo such as the mark beside a company name is not used as the company. A clean organisation line elsewhere on the card wins.
- If all OCR passes agree on an email domain that is one character away from the website/company brand (for example a `b` read as `t`), and the local part matches the printed name, the domain is repaired. Weak or conflicting evidence leaves the email as read.
- Multi-column address blocks keep their building, organisation and office-suite lines; unit numbers printed as `02.01`, `a02-01` or `g03-46` become `#02-01` and `#03-46`. PO boxes, existing `#01-02` units, Japanese `〒` addresses and street ranges are left alone.
- Email, address and company fields show the full printed values; if a card still needs a tweak, open it in Review.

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
node tests/deployment.js https://app.cardflow.work/  # test the public site
```

The deployment check uses a fresh Chromium profile and fictional contacts. It verifies the manifest and offline cache, disconnects the browser, scans the sample and two cards on a printed page, exports a JSON archive and checks the saved contacts after reload. Supply your own Pages URL with its trailing slash to test a fork.

Use a recent browser with IndexedDB, module workers, WebAssembly SIMD, OffscreenCanvas 2D, and createImageBitmap. The production service worker versions its cache from file contents. It activates only after every file passes the new build’s SHA-256 check. The site is about 55 MB uncompressed, primarily the ONNX Runtime binary, card readers and segmentation models. The false-positive screen is a small rule and feature module; its optional logistic verifier is bundled as JSON and disabled by default. The visual duplicate check is a few KB of JavaScript; it runs only on recent same-session captures and adds about 15 ms per crop while the queue is idle. A hard card can take roughly 13 to 18 seconds for the second OCR read on a loaded machine; normal cards pay only a sub-millisecond trigger check. Multi-select keeps only a small set of ticked ids in memory and uses no storage. Retained originals add roughly 0.4 to 1.4 MB per source photo or camera frame to local browser storage (shared by cards from that source); they are never exported and are removed with the last scan that uses them. The three Indra model files total **472,800 bytes**, plus 20,799 bytes of metadata. The Chinese, Japanese and Korean readers add about 9.2 MB plus their dictionaries; the PP-OCRv6 small fallback adds 21.2 MB and is initialized only when a low-confidence card triggers it; the two segmentation exports (384 still and 512 capture/live fallback) add about 6.2 MB. Model files, QR runtime, icons and font are all packaged locally.

## Model & validation

See [EVALUATION.md](EVALUATION.md) for data provenance, measured limitations, model links and retraining instructions. Model and component notices are included in the built site under Settings.
