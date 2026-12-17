<p align="center">
  <a href="https://siva-sub.github.io/cardflow/"><img src="docs/images/icon.png" width="84" height="84" alt="Cardflow app icon"></a>
</p>
<h1 align="center">Cardflow</h1>
<p align="center">Scan business cards with your phone and save them as contacts.<br>Photos and contact details stay on your device.</p>
<p align="center">
  <strong><a href="https://siva-sub.github.io/cardflow/">Open the scanner</a></strong> &nbsp; · &nbsp;
  <a href="#install-on-your-phone">Install on your phone</a> &nbsp; · &nbsp;
  <a href="https://github.com/siva-sub/cardflow/releases/latest">Download a release</a>
</p>

![Cardflow on a phone: start the camera, capture two separate cards, then review the contact and its QR code](docs/images/mobile.png)

## Try it in a minute

Open [Cardflow](https://siva-sub.github.io/cardflow/) and tap **Try a sample card**. When Maya Chen appears, tap her name to see the card, contact details and QR link. The sample needs no account or camera access. You can delete it from the review screen.

For your own cards:

1. Tap **Start camera** and allow access, or choose **Upload** to use photos you already have.
2. Lay the cards flat with a small gap between them. Look for **one green outline per card**. Hold still until **Saved** appears, then swap in the next cards. There’s no need to tap the shutter each time.
3. Tap a scan to check the name, email, phone number and QR data against the image. Correct any mistakes, then tap **Save**.
4. Tap **Export** to send the batch to your address book, spreadsheet or CRM.

Want to see how it handles a busy background? Save [this two-card photo](docs/images/test-cards.png) and open it with **Upload**. You should get two contacts, not the email on the paper underneath.

<details>
<summary>See the two-card example on desktop</summary>

![Two cards outlined separately on a printed page, with Alex Lee and Maya Chen in the session](docs/images/desktop.png)

The screenshots use fictional contacts and a simulated camera feed.

</details>

## Features

- **Scan a stack or a whole table.** Cardflow keeps reading earlier scans while you capture more. For cards arranged in rows, choose **Layout** and match the grid.
- **Straighten tilted cards.** The scanner corrects rotation and perspective. If it misses an edge, use **Crop & rotate** to drag the four corners yourself.
- **Read print and QR codes together.** Automatic recognition checks Latin text, Simplified Chinese and Korean line by line. A single card can use more than one script. QR links never open automatically.
- **Keep events separate.** Name a session after a conference or meeting. Resume it later, or search all sessions from **Contacts**.
- **Group duplicates without losing the originals.** Cardflow matches personal email addresses or a name and phone number. A shared office number alone won’t merge two people. Set the default country in **Settings** to normalize local numbers.

| If you want to… | Choose | What you get |
| --- | --- | --- |
| Add people to Apple or Google Contacts | **Phone contacts** | A vCard (`.vcf`) for each grouped contact in one file |
| Follow up in a spreadsheet or CRM | **Spreadsheet or CRM** | A CSV with one row per contact, session details and QR data |
| Keep the images and original text | **Full scan archive** | JSON with contact fields, card images, raw text and QR payloads |

## Install on your phone

Open [the scanner](https://siva-sub.github.io/cardflow/) in your regular browser, not inside a messaging app.

- **Android:** Tap **Install app** or use Chrome’s menu.
- **iPhone or iPad:** In Safari, tap **Share → Add to Home Screen**.

Open the installed app online once and wait for **Offline ready**. After that you can scan and export without a connection. Install before your first batch: some phones keep installed apps and browser tabs in separate storage.

## Privacy and limits

Cardflow downloads its recognition models from the same site as the app. It doesn’t upload your scans, send them to an OCR service, or sync your address book. **Export important contacts before clearing browser data or uninstalling.** The JSON archive is for your records; there is no in-app restore yet.

Check small print and email addresses before importing. Glare, curved cards and touching edges can confuse the scanner. Traditional Chinese coverage is limited. Vertical text, handwriting and other scripts aren’t reliable. [Read the test results and limitations](EVALUATION.md).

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
