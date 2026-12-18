const choices = [
  [
    'Phone contacts',
    'VCF',
    'Add people to <a href="/guides/vcard-vs-csv/">iPhone or Google Contacts</a>. Check Notes before forwarding a vCard.',
  ],
  [
    'Spreadsheet or CRM',
    'CSV',
    'Get one row per contact, with session names and QR data. Match the columns to your CRM before importing.',
  ],
  [
    'CSV with photos',
    'ZIP',
    'Keep the front and back images beside the contact rows. Extract the ZIP and open its gallery to find the card you remember by colour.',
  ],
  [
    'Follow-up tracker',
    'CSV',
    'Assign a colleague to each conversation. The Owner, Next step, Follow up on and Status columns start blank.',
  ],
  [
    'Email list',
    'TXT or copy',
    'Copy distinct addresses or save a text file. Ask before adding anyone to a mailing list.',
  ],
  [
    'Printable directory',
    'Print or PDF',
    'Make a contact sheet with optional vCard QR codes. Private notes and original QR data stay out. For one person, look for Contact QR &amp; print.',
  ],
  [
    'Scan log',
    'CSV',
    'Check every scan, including duplicates, against the original OCR text and QR data.',
  ],
  [
    'Full scan archive',
    'JSON',
    'Keep the images, fields and raw scan data together. Treat this as a sensitive file, even if you only need one email address.',
  ],
]

export default {
  slug: 'cardflow-features',
  title: 'Cardflow features: scan business cards, QR codes and both sides',
  seoTitle: 'Cardflow Features: Business Card OCR, QR Codes & 8 Exports',
  description:
    'See what Cardflow reads from a business card and its QR code. Compare eight free export options, including vCard, CSV with photos and a follow-up tracker.',
  lead: 'Alex Lee’s business card has a phone number. His QR code doesn’t. Cardflow reads the print and the code in the same scan, but whether the number lands in your address book depends on how you save the contact.',
  sections: [
    {
      id: 'qr-codes',
      title: 'Does a business card QR code contain the whole contact?',
      body: [
        '<p>Sometimes it’s just a link. We scanned <a href="/guides/scan-business-cards-free/#two-cards">two fictional cards in one photo</a> with Cardflow 1.6.1 offline in Chromium. Tap either scan in <strong>Current session</strong> to check its QR data.</p>',
        '<div class="qr-pair"><figure><img src="/images/guides/qr-link.webp" width="696" height="328" loading="lazy" alt="QR · Link shows the sample website and a Copy data button."><figcaption><strong>Maya’s card.</strong> Her code points to a website. Cardflow shows the address without opening it.</figcaption></figure><figure><img src="/images/guides/qr-vcard.webp" width="696" height="606" loading="lazy" alt="QR · vCard shows Alex Lee and his email, but no phone number."><figcaption><strong>Alex’s card.</strong> The code contains a vCard. The phone number is only in the print.</figcaption></figure></div>',
        '<p>We downloaded both versions of Alex’s contact. <strong>Save QR contact (.vcf)</strong> gave us his name and email. <strong>Export → Phone contacts</strong> also included Forest Labs, his job title and the UK phone number. Choose Export if you’ve corrected a spelling or added a number by hand.</p>',
        '<aside class="tip">A <strong>MECARD</strong> code can store contact details too. If the printed card and the code disagree, ask which number is current before you replace an existing contact.</aside>',
      ].join('\n'),
    },
    {
      id: 'scanning',
      title: 'What else can I scan?',
      body: [
        '<ul><li><strong>A stack of cards.</strong> Use the camera or tap <strong>Add photos</strong> to select several images at once. Leave a gap between cards, or try <a href="/guides/bulk-scan-business-cards/#overlap">Overlap mode</a> for a photo you can’t retake.</li>',
        '<li><strong>One card with two sides.</strong> Choose <strong>Front &amp; back</strong> for a name on the front and an address on the back. You can also add a back to a saved scan.</li>',
        '<li><strong>Bilingual name cards.</strong> Optical character recognition (OCR) reads printed Latin text, Simplified Chinese and Korean. <a href="/guides/chinese-korean-business-card-scanner/">Check both spellings</a> before saving the name.</li></ul>',
        '<p>For a long batch, open <strong>Check cards</strong>. Swipe right for <strong>Correct</strong> and left for <strong>Review</strong>. Use <strong>Pick text</strong> when the right words landed in the wrong field.</p>',
      ].join('\n'),
    },
    {
      id: 'exports',
      title: 'All eight export options, and when to use them',
      body: [
        '<p>Open <strong>Export</strong> in a session. Read the two counts at the top. If a person handed you the same card twice, you might want one entry in Contacts but both scans in your records.</p>',
        '<div class="table-scroll" tabindex="0" role="region" aria-label="Eight export options"><table><caption>What each option saves</caption><thead><tr><th scope="col">Menu option</th><th scope="col">Use it to…</th></tr></thead><tbody>',
        ...choices.map(
          ([name, type, use]) =>
            `<tr><th scope="row">${name}<br><small>${type}</small></th><td>${use}</td></tr>`,
        ),
        '</tbody></table></div>',
        '<div class="example"><h3>Which CSV should I send to a colleague?</h3><p>If your colleague promised to send a proposal, choose <strong>Follow-up tracker</strong>. Fill in the next step before handing it over. To see the columns, <a download href="/guides/examples/follow-up.csv">download a sample tracker</a> with fictional contacts.</p></div>',
      ].join('\n'),
    },
    {
      id: 'offline',
      title: 'What works for free and offline?',
      body: '<p>Scanning, reviewing and all eight export options are free. Use <a href="https://app.cardflow.work/">Cardflow in your browser</a> or <a href="/guides/install-cardflow/">install the web app</a> on your device. Open it online and wait for <strong>Offline ready</strong> before disconnecting. Scans stay in that browser, so <a href="/guides/offline-business-card-scanner/">check your local copy</a> before switching devices or clearing site data.</p>',
    },
  ],
  cta: 'Try the sample card and compare the printed details with its QR code.',
}
