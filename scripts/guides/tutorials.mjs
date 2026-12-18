export default [
  {
    slug: 'scan-business-cards-free',
    title: 'How to scan business cards for free on iPhone or Android',
    seoTitle: 'Scan Business Cards for Free on iPhone & Android | Cardflow',
    description:
      'Scan business cards for free on iPhone or Android, with no account or subscription. Try a two-card photo, compare the results and export to contacts or CSV.',
    lead: 'Open Cardflow in your browser, tap Start camera and hold your phone over a business card. Choose Export → Phone contacts to save a vCard. Scanning, checking the details and downloading the file are all free. You don’t need an account.',
    sections: [
      {
        id: 'first-scan',
        title: 'Can I try it without sharing my camera?',
        body: [
          '<p>Yes. <a href="https://app.cardflow.work/" data-launch="sample">Open the free business card scanner</a>. In an empty <strong>Current session</strong>, tap <strong>Try a sample card</strong>. Look for Maya Chen at Northline Studio. Tap the result to compare each field with the photo.</p>',
          '<p>If someone sent you a picture, tap <strong>Add photos</strong> on the <strong>Scanner</strong> tab. Choose one or more images from your phone’s photo library or files. Skip the screenshot if you have the original. Small type tends to disappear first when a picture gets resized.</p>',
          '<p>On a computer, choose <strong>Add photos</strong> or drag one or more image files from a folder. You can drop them anywhere on the <strong>Scanner</strong> tab when no dialog is open.</p>',
        ].join('\n'),
      },
      {
        id: 'two-cards',
        title: 'Can I scan multiple business cards in one photo?',
        body: [
          '<p>Yes. Here’s a test you can repeat. The two cards below sit on a printed page with its own email address. That extra address makes it easy to spot a bad crop.</p>',
          '<figure class="scan-example"><img src="/guides/examples/two-business-cards.png" width="1800" height="1300" loading="lazy" alt="Two fictional business cards for Maya Chen and Alex Lee, spaced apart over a printed meeting agenda."><figcaption><a download href="/guides/examples/two-business-cards.png">Download the two-card test image</a> (PNG)</figcaption></figure>',
          '<p>In an empty session, choose <strong>Add photos</strong> and select the downloaded image. We ran this test in Chromium with Cardflow 1.6.1 after <strong>Offline ready</strong>, with the connection switched off.</p>',
          '<div class="example"><h3>What the scanner picked up</h3><ul><li><strong>Maya Chen:</strong> the email came from the printed card. Her QR code points to a web address.</li><li><strong>Alex Lee:</strong> his QR code contains a vCard. The phone number came through with the UK country code, +44.</li><li><strong>The meeting agenda:</strong> its email address didn’t appear in either scan.</li></ul></div>',
          '<p>If you’ve already tried the built-in sample, you might be looking at three scans and only two contacts. Maya appears twice. <strong>Export → Scan log</strong> keeps all three scans. <strong>Spreadsheet or CRM</strong> groups the matching cards.</p>',
          '<p>These are clean, fictional cards. For real ones, I’d use a plain background and put shiny or unusually small cards in a separate photo.</p>',
        ].join('\n'),
      },
      {
        id: 'camera',
        title: 'One card, two sides or a whole stack?',
        body: [
          '<ol><li>Put the card on a plain surface in indirect light. For a white card, a dark notebook makes a good background.</li><li>For a single side, tap <strong>Start camera</strong> and grant camera access. Hold still until you see <strong>Saved</strong>. If both sides matter, choose <strong>Front &amp; back</strong> before you start and follow the prompts to flip the card.</li><li>For a batch, lay out a few cards at a time. Leave a visible strip of background around each one. Check the number of saved scans before you move the cards.</li></ol>',
          '<aside class="tip"><strong>Only the small print is blurry?</strong> Move closer and scan that card on its own. If a glossy stripe hides a phone number, turn the card away from the light first.</aside>',
        ].join('\n'),
      },
      {
        id: 'proofread',
        title: 'Check the part you’ll actually use',
        body: [
          '<p>Optical character recognition (OCR) can turn a lowercase <em>l</em> into a <em>1</em>. That’s easy to miss in a name. In an email address it can send a proposal to the wrong person.</p>',
          '<p>Open <strong>Check cards</strong> and compare the printed details with the result. Swipe right for <strong>Correct</strong>, left for <strong>Review</strong>. Open a flagged card to fix it. If the job title landed in the company field, use <strong>Pick text</strong> to move that line.</p>',
        ].join('\n'),
      },
      {
        id: 'save',
        title: 'Where does the contact go?',
        body: [
          '<p>Scans stay in this browser. To put someone in your address book, choose <strong>Export → Phone contacts</strong> and <a href="/guides/vcard-vs-csv/">import the vCard</a>. For a list you can sort, choose <strong>Spreadsheet or CRM</strong>.</p>',
          '<p>Before a trip, open the scanner online and wait for <strong>Offline ready</strong>. Try opening it again in airplane mode. Use that same browser for the event, and export your contacts before clearing its data.</p>',
        ].join('\n'),
      },
    ],
    cta: 'Start with the sample card. You can leave your camera off.',
  },
  {
    slug: 'business-cards-to-excel-google-sheets',
    title: 'How to scan business cards into Excel or Google Sheets',
    seoTitle: 'Scan Business Cards to Excel or Google Sheets | Cardflow',
    description:
      'Turn business cards into a CSV for Excel or Google Sheets. Try a sample file, keep phone numbers intact and check why two scans can become one row.',
    lead: 'Choose Export → Spreadsheet or CRM in Cardflow to download a CSV with one row per contact. If you need a row for every card you photographed, choose Scan log instead. The distinction matters when someone hands you the same card twice.',
    sections: [
      {
        id: 'choose',
        title: 'Which spreadsheet do you need?',
        body: [
          '<p>Name your session with the pencil beside <strong>Current session</strong>. Scan the batch, check the names and tap <strong>Export</strong>. Pick the file based on what someone will do with it.</p>',
          '<div class="table-scroll" tabindex="0" role="region" aria-label="Spreadsheet export choices"><table><caption>Four ways to export the same batch</caption><thead><tr><th scope="col">What you need</th><th scope="col">Export option</th></tr></thead><tbody>',
          '<tr><th scope="row">A mailing or CRM list</th><td>Spreadsheet or CRM</td></tr><tr><th scope="row">An owner and a next step for each person</th><td>Follow-up tracker</td></tr>',
          '<tr><th scope="row">A row for each original scan, including the text the scanner read</th><td>Scan log</td></tr><tr><th scope="row">A spreadsheet and the card images</th><td>CSV with photos. Unzip it first.</td></tr></tbody></table></div>',
        ].join('\n'),
      },
      {
        id: 'import',
        title: 'Keep the leading zero in a phone number',
        body: [
          '<p>Double-clicking a CSV tells your spreadsheet to guess what each column means. A phone number that starts with zero can lose that digit. I’d import the file explicitly, even for a short list.</p>',
          '<h3>Excel on desktop</h3><p>In a blank workbook, choose <strong>Data → From Text/CSV</strong>. Select the file. In versions with Power Query, choose <strong>Transform Data</strong>, set the Phone column to Text before any numeric conversion, then load the table. <a href="https://support.microsoft.com/en-us/excel/get-started/import-or-export-text-txt-or-csv-files">Microsoft’s CSV instructions</a> cover other versions.</p>',
          '<h3>Google Sheets</h3><p>In a blank sheet, choose <strong>File → Import → Upload</strong>. Select the CSV and insert a new sheet. If offered, uncheck the option to convert text to numbers, dates and formulas. <a href="https://support.google.com/docs/answer/12236443?hl=en">Google’s import guide</a> explains how to append to an existing sheet instead.</p>',
          '<aside class="tip"><strong>Already lost a digit?</strong> Changing the cell format now won’t bring it back. Reimport the original CSV and compare the first number with the card.</aside>',
        ].join('\n'),
      },
      {
        id: 'example',
        title: 'Why are there fewer rows than scans?',
        body: [
          '<div class="example"><h3>Try a file with two scans of one person</h3><p>The sample uses fictional contacts. Maya’s two cards share an email address. In the exported sheet her <strong>Source count</strong> is 2, with both session names in one cell.</p><a download href="/guides/examples/contacts.csv">Download the sample CSV</a></div>',
          '<p>If the count surprises you, compare the grouped contact with <strong>Scan log</strong> before importing again. Check the Notes and QR data columns too. A colleague who needs two email addresses probably doesn’t need your entire scan log.</p>',
        ].join('\n'),
      },
    ],
    cta: 'Name a session, scan a few cards and export your first spreadsheet.',
  },
  {
    slug: 'vcard-vs-csv',
    title: 'vCard vs. CSV: how do I save business cards to my contacts?',
    seoTitle: 'vCard vs. CSV for iPhone and Google Contacts | Cardflow',
    description:
      'Choose VCF for your phone’s address book or CSV for a spreadsheet. See how to import business cards into iPhone or Google Contacts and check for duplicates.',
    lead: 'To call someone from your phone, use vCard (.vcf). To sort people by company or share a follow-up list, use CSV. Cardflow makes both files from the same scans, so you can change your mind without taking another photo.',
    sections: [
      {
        id: 'difference',
        title: 'One person, two phone numbers',
        body: [
          '<p>Suppose a card lists an office line and a mobile. A vCard can store both as separate phone numbers on the same contact. Cardflow’s CSV puts both numbers on separate lines in one Phone cell. They look fine in a spreadsheet, but a contacts importer might expect a different column for each number.</p>',
          '<div class="example"><h3>Compare the files</h3><p>These samples contain the same fictional contacts. Download the one that suits your task. If you test an import, remove the sample entries afterwards.</p><p><a download href="/guides/examples/contacts.vcf">Sample vCard</a> &nbsp; <a download href="/guides/examples/contacts.csv">Sample CSV</a></p></div>',
          '<p>For a phone, choose <strong>Export → Phone contacts</strong>. Check your notes first. The exported vCard can include them, so don’t forward the whole file just to introduce two people.</p>',
        ].join('\n'),
      },
      {
        id: 'iphone',
        title: 'Import a vCard on iPhone',
        body: [
          '<p>If the file is already on your iPhone, open it from Downloads and review the contact preview. If you received it by email or message, <a href="https://support.apple.com/guide/iphone/iph356499f31/ios">Apple recommends tapping the .vcf attachment</a>. Follow the prompt to add the contacts.</p>',
          '<aside class="tip"><strong>Using Google Contacts on your iPhone?</strong> If the same account already syncs contacts to this phone, import into Google once. A second import on the phone can give you two copies.</aside>',
        ].join('\n'),
      },
      {
        id: 'google',
        title: 'Import into Google Contacts',
        body: [
          '<ol><li>On a computer, open <a href="https://contacts.google.com/">Google Contacts</a>. Check the account in the corner, especially if you use separate personal and work accounts.</li><li>Click <strong>Import → Select file</strong>. Choose the .vcf file and click <strong>Import</strong>.</li><li>Search for a name from the batch and check both numbers. On Android, make sure you’re viewing contacts from the same synced account.</li></ol>',
          '<p><a href="https://support.google.com/contacts/answer/15147365?hl=en">Google also accepts CSV files</a>, but it expects its own column names. If you already have the scans, exporting a vCard is usually quicker than remapping a spreadsheet.</p>',
        ].join('\n'),
      },
      {
        id: 'privacy',
        title: 'Does a scan sync automatically?',
        body: [
          '<p>No. The scanner stores the cards in your browser. Importing a file into an online address book sends those details to the account you choose. If the contacts need to stay local, keep the export on your device and check your address book’s sync settings.</p>',
        ].join('\n'),
      },
    ],
    cta: 'Scan a card, then choose Phone contacts to save a vCard.',
  },
]
