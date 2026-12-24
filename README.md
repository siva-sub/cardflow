<p align="center">
  <a href="https://cardflow.work/"><img src="docs/images/icon.png" width="84" height="84" alt="Cardflow app icon"></a>
</p>
<h1 align="center">Cardflow: Free business card scanner</h1>
<p align="center">Scan business cards and QR codes in your browser or install the web app on your phone or computer.<br>Cardflow works offline after setup. Photos and contact details stay on your device.</p>
<p align="center">
  <strong><a href="https://cardflow.work/">Cardflow website</a></strong> &nbsp; · &nbsp;
  <a href="https://app.cardflow.work/">Open the scanner</a> &nbsp; · &nbsp;
  <a href="https://cardflow.work/guides/install-cardflow/">Install Cardflow</a> &nbsp; · &nbsp;
  <a href="https://github.com/siva-sub/cardflow/releases/latest">Download a release</a>
</p>

![Cardflow on a phone: start the camera, capture two separate cards, then review the contact and its QR code](docs/images/mobile.png)

## Try it in a minute

Open [Cardflow](https://app.cardflow.work/) and tap **Try a sample card**. When Maya Chen appears, tap her name to see the card, contact details and QR link. The sample needs no account or camera access. You can delete it from the review screen.

For your own cards:

- On your phone, open the **Scanner** tab, tap **Add photos** and select one or more images from your photo library or files.
- On your computer, choose **Add photos** or drag and drop one or more image files anywhere on the **Scanner** tab. Close any open dialog first.
- For paper cards, tap **Start camera** and allow access. Lay the cards flat with a small gap between them. Look for **one green outline per card**. Hold still until **Saved** appears, then swap in the next cards. There’s no need to tap the shutter each time.

Tap a scan to check the name, email, phone number and QR data against the image. Correct any mistakes, then tap **Save**. Tap **Export** to send the batch to your address book, spreadsheet or CRM.

Want to see how it handles a busy background? Save [this two-card photo](docs/images/test-cards.png) and open it with **Add photos**. You should get two contacts, not the email on the paper underneath.

<details>
<summary>See the two-card example on desktop</summary>

![Two cards outlined separately on a printed page, with Alex Lee and Maya Chen in the session](docs/images/desktop.png)

The screenshots use fictional contacts and a simulated camera feed.

</details>

## Features

- **Check a batch.** Tap **Check cards** in a session. Compare each photo with the details below it. Swipe right for **Correct**, left for **Review**. Open **Review** to fix the flagged cards one at a time. Use **Correct → Export correct cards** to leave unchecked cards out of an export.
- **Capture a group of cards.** **Auto detect** finds the cards in a photo or camera frame, including overlapping cards, and saves each one as its own contact. Landscape photos hold up to 32 cards and a camera batch up to 16. A very dense pile may still need **Layout → Overlap** or a second photo. [How the model was trained and tested](SEGMENTATION.md).
- **Read tricky layouts.** If a business card is missing details after the first pass, the scanner checks the printed layout with a small on-device YOLO11n model. It helps distinguish a name from a company or job title. [See the comparison](FIELD-DETECTION.md).
- **Redo OCR.** Open a scan in Review and choose **Redo OCR** to run recognition again on the current image without changing the crop. Automatic fields refresh, while your manual edits are kept; if the scan has manual edits you can choose **Keep edits** or **Replace all fields**. It also recovers failed or empty reads. Errors are still shown under Original OCR text.
- **Keep all printed details.** The parser separates names, stacked titles, company legal forms, addresses, notes and registrations, prefers a clean organisation line over a symbol-only logo, joins multi-column address blocks and normalises unit numbers (for example `#02-01`, `#03-46/49/33`). A single OCR glyph slip in an email domain is repaired only when every OCR pass agrees, the local part matches the person and the website/company support the candidate domain. Fax numbers go to Notes instead of Phone. Low-confidence lines get a second PP-OCRv6 pass, and suspicious cards (garbled or mixed-script names, title fragments, email/website or address inconsistencies) get a budgeted retry with negated, 2x and PP-OCRv6 readings merged field by field. Exact contact capture on the 42-card evaluation set rose from 23/42 to 28/42 and without address from 28/42 to 31/42; Japanese horizontal print is supported. [See the field results](EVALUATION.md#1100-targeted-hard-card-ocr-dense-recall-evaluation-and-visual-duplicate-tags).
- **Scan both sides as one contact.** Tap **Front & back**, scan the front, then flip the card. Check the previews and tap **Save both sides**. Already scanned the front? Open it and tap **+ Add back**. A small on-device classifier adds a likely front/back hint in Review for single-side scans.
- **Correct a field without retyping.** In Review, tap **Pick text**, choose the right line on the photo, select the field it belongs in and tap **Use text**. Check your changes before saving.
- **Scan a stack or a whole table.** Tap **Layout** and pick the picture that matches your cards: one, side by side, stacked, or four. For a larger sheet, adjust **Custom grid** and check the preview.
- **Straighten and extend the crop.** The scanner corrects rotation and perspective. **Crop & rotate** now opens the full original photo or the camera's captured viewfinder frame for scans made by this version, with the current card region marked, so you can drag the corners outward to recover a clipped edge or missed print, rotate, or select **Whole photo**. Older scans show their saved crop and can load the original photo once. Applying rereads text and QR codes; manual field edits are kept.
- **Read print and QR codes together.** Automatic recognition checks Latin text, Simplified Chinese, Japanese and Korean line by line. A single card can use more than one script. QR links never open automatically.
- **Keep events separate.** Name a session after a conference or meeting. Resume it later, or search all sessions from **Contacts**.
- **Spot repeat captures from a moving pile.** A small on-device visual check compares a new capture with recent scans from the same session. High-confidence repeats get a **Duplicate** tag and near matches a **Possible duplicate** tag; originals are kept and nothing is folded, skipped or overwritten. Clear the tag in Review with **Keep as separate scan**. Contact matches remain a separate **Match** tag.
- **Select and delete several scans or contacts.** In Current session, a saved session or Contacts, choose **Select**, tick the rows, then **Delete**; use **Select all**, **Clear** and **Done**. The confirmation shows how many scans or contacts will go, and deleting a contact removes all its scans. Collections with a pending read can be deleted too; duplicate originals are promoted to keep the remaining copies linked. Selection is per view and there is no undo after confirmation.
- **Screen out non-card regions.** A conservative card-likeness screen runs after detection and rejects dark clothing, desk patches, edge-on stacks and fragments of a card that was already found. It is trained on training-only scenes and hard negatives and never removes edge-fallback cards; the learned verifier is kept off by default. [See the false-positive results](EVALUATION.md#191-false-positive-screen-matching-at-scale-and-pile-capture).
- **Group duplicates without losing the originals.** Cardflow matches personal email, matching QR records, or a compatible name plus phone. Shared role mailboxes and office lines never merge different people on their own, and conflicting personal emails or employers block a match. Name variants, initials and CJK/English aliases are recognized. **Matching scans** shows why cards matched; use **Not the same** to split a wrong match and **Allow matching again** in Review to undo it. Set the default country in **Settings** to normalize local numbers.

## Take your contacts with you

A QR code can be a contact, not just a link. Tap **Save QR contact (.vcf)** to save the details encoded in a vCard or MECARD. To include the print on the card and your edits, use **Export** instead.

Name a session after your event. **Export** shows how many separate contacts you have, even if you scanned someone twice.

| If you want to… | Choose | What you get |
| --- | --- | --- |
| Add people to Apple or Google Contacts | **Phone contacts** | A vCard (`.vcf`) for each grouped contact in one file |
| Import into a CRM | **Spreadsheet or CRM** | A CSV with one row per contact, session details and QR data |
| Keep card photos with the spreadsheet | **CSV with photos** | A ZIP with a contact CSV, all saved fronts and backs, and a gallery you can open offline |
| Assign next steps after an event | **Follow-up tracker** | Contact details, notes and space for the owner, next step, date and status |
| Email people who opted in | **Email list** | Unique addresses to copy into Bcc or download as text |
| Share a contact sheet | **Printable directory** | Print or save as PDF, with optional contact QR codes and no private notes |
| Check every scan, including repeats | **Scan log** | A chronological CSV with original OCR and QR data |
| Keep the images and original text | **Full scan archive** | JSON with contact fields, card images, raw text and QR payloads |

Extract the ZIP before opening the gallery. Each contact has one CSV row. The **Front photos** and **Back photos** columns list the matching files in the `photos` folder, including repeat scans. Check the pictures for private details before sharing.

For a single contact, **Contact QR & print** turns the reviewed details into a scannable vCard. It leaves out your private notes.

<details>
<summary>See the scanner, both sides, text correction and exports</summary>

<p align="center">
  <img src="docs/images/scanner.png" width="31%" alt="Start a single or two-sided scan">
  <img src="docs/images/both.png" width="31%" alt="Preview both sides before saving one contact">
  <img src="docs/images/pick.png" width="31%" alt="Assign a recognized line to the correct field">
</p>

<p align="center">
  <img src="docs/images/layout.png" width="31%" alt="Choose the illustrated layout that matches the cards">
  <img src="docs/images/qr.png" width="31%" alt="Review a vCard and save a QR contact">
  <img src="docs/images/exports.png" width="31%" alt="Session export choices for contacts, follow-up and original scans">
</p>

</details>

## Install on your phone

[Installation guide with screenshots](https://cardflow.work/guides/install-cardflow/) · [Scanning and export guides](https://cardflow.work/guides/)

Open [the scanner](https://app.cardflow.work/) in your regular browser, not inside a messaging app.

- **Android or desktop:** Tap **Install app** when your browser offers it. If you choose **Not now**, the header button stays hidden for 30 days. You can still install from **Settings** when your browser allows it, or use the browser menu.
- **iPhone or iPad:** In Safari, tap **Share → Add to Home Screen → Add**. In Cardflow, **Settings → Add to Home Screen** shows the steps. Safari can’t always tell that you’ve installed the app, so choose **Already added** to hide this help.

Open the installed app online once and wait for **Offline ready**. After that you can scan and export without a connection. Install before your first batch: some phones keep installed apps and browser tabs in separate storage.

**Updates:** Open Cardflow online. If you have an older version without an update prompt, allow the download to finish, then reopen the app or reload the page. In version 1.5 and later you can also choose **Settings → Check for updates**. When a new version is ready, finish editing and tap **Reload now**. No reinstall or storage reset is needed.

## Privacy and limits

Cardflow downloads its recognition models from the same site as the app. It doesn’t upload your scans, send them to an OCR service, or sync your address book. **Export important contacts before clearing browser data or uninstalling.** The JSON archive is for your records; there is no in-app restore yet.

Check small print and email addresses before importing. Glare, curved cards and touching edges can confuse the scanner. A very dense pile can still lose cards or add fragments, and a moving pile can save the same card more than once; duplicate tags mark likely repeats, **Matching scans** groups duplicate contacts, and **Layout → Overlap** handles a pile. Hard cards can take roughly 13 to 18 seconds for the second read on a loaded machine; normal cards are unchanged. Cardflow keeps the fitted original photo or camera frame locally for recropping (typically 0.4 to 1.4 MB per source, shared by all cards from the same photo or frame). Original sources are not included in exports and are deleted with the last scan that uses them; scans saved before 1.12 have no source until you load the original file once in Crop & rotate. Traditional Chinese coverage is limited. Japanese is read for horizontal print; vertical text, handwriting and other scripts aren’t reliable. The camera scans what is inside the viewfinder, so keep card edges in view; a very low-contrast card on a pale desk can still be missed by live capture and is better added as a photo. [Read the test results and limitations](EVALUATION.md).

## Run it yourself

Use Node.js 24 and npm. The models are included; you don’t need an API key, training data or a backend.

```sh
git clone https://github.com/siva-sub/cardflow.git
cd cardflow
npm ci
npm run dev
```

Open [localhost:4173](http://127.0.0.1:4173/). For offline support, run `npm run build` and serve `dist/` over HTTPS or localhost. To publish a fork, select **Settings → Pages → GitHub Actions** and run **Publish Cardflow**.

[Setup and troubleshooting](GUIDE.md) · [Models and evaluation](EVALUATION.md) · [Component credits](public/credits.txt) · [Builds and deployments](https://github.com/siva-sub/cardflow/actions/workflows/pages.yml)

## License

Cardflow is available under the [GNU Affero General Public License, version 3](LICENSE). Third-party components retain their original licenses. The [model credits](public/credits.txt) and training notes for the [field detector](FIELD-DETECTION.md) and [card masks](SEGMENTATION.md) describe the included weights.
