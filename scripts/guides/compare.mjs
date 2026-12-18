export default [
  {
    slug: 'free-business-card-scanner-comparison',
    title: 'Free business card scanners: Cardflow, HubSpot or Live Text?',
    seoTitle: 'Free business card scanner comparison | Cardflow',
    description:
      'Compare Cardflow, HubSpot’s free scanner and iPhone Live Text for sending an email, saving a CRM contact or turning a stack of cards into a spreadsheet.',
    lead: 'If you just need to email someone from your iPhone, I’d use Live Text. Scan directly into HubSpot if that’s where your team keeps contacts. For a stack of cards you want in a spreadsheet or your address book, I’d choose Cardflow.',
    sections: [
      {
        id: 'compare-scanners',
        title: 'What you get from the same card',
        body: [
          '<div class="table-scroll" tabindex="0" role="region" aria-label="Business card scanning options">',
          '<table>',
          '<caption>Setup and results for each tool</caption>',
          '<thead><tr><th scope="col">Tool</th><th scope="col">What you need</th><th scope="col">Result</th><th scope="col">What’s left to do</th></tr></thead>',
          '<tbody>',
          '<tr><th scope="row">Live Text</th><td>Camera or Photos on a compatible iPhone</td><td>Text to copy or an address to email</td><td>Put the details into separate columns if you want a spreadsheet.</td></tr>',
          '<tr><th scope="row">HubSpot</th><td>The HubSpot mobile app and access to your team’s CRM</td><td>A contact in HubSpot</td><td>Confirm the fields and save each card before scanning the next.</td></tr>',
          '<tr><th scope="row">Cardflow</th><td>A browser on your phone or computer. No account needed.</td><td>A CSV or vCard file</td><td>Import the file into your address book or CRM yourself.</td></tr>',
          '</tbody>',
          '</table>',
          '</div>',
        ].join('\n'),
      },
      {
        id: 'live-text',
        title: 'Use Live Text for a single detail',
        body: [
          '<p>Point the camera at the card or open a picture of it in Photos. Tap the Live Text button, then tap the email address to start a message. Apple’s <a href="https://support.apple.com/en-us/120004">Live Text instructions</a> explain how to call a number, too. Depending on the image, you may see <strong>Add to Contacts</strong>.</p>',
          '<p>If you already have the person’s number, I’d copy just the email address into the existing contact to avoid a duplicate.</p>',
          '<p>You’ll need an iPhone XS, XR or newer with at least iOS 15. Apple also lists the <a href="https://www.apple.com/ios/feature-availability/#live-text-live-text">languages Live Text supports</a>.</p>',
        ].join('\n'),
      },
      {
        id: 'hubspot',
        title: 'Skip the import if you use HubSpot',
        body: [
          '<p>HubSpot’s <a href="https://www.hubspot.com/products/business-card-scanner-app">free business card scanner</a> can create a contact directly in your team’s CRM. A colleague with access can open the record on a computer without waiting for you to send a spreadsheet.</p>',
          '<p>In the mobile app, tap the create icon, then <strong>Scan card or QR code</strong>. On Android, tap <strong>Scan card</strong> next. Photograph the card, adjust the corners, check the suggested fields and tap <strong>Save</strong>. HubSpot’s <a href="https://knowledge.hubspot.com/import-and-export/import-contacts-on-the-hubspot-mobile-app">mobile import guide</a> lists Android devices and iPhones with iOS 16 or later. The card scanner doesn’t support iPads.</p>',
        ].join('\n'),
      },
      {
        id: 'cardflow',
        title: 'When two scans belong to one person',
        body: [
          '<p>Suppose you and a colleague both picked up a card from the same supplier. Scan both copies in one Cardflow session, then tap <strong>Check cards</strong> to compare the details with the photos.</p>',
          '<p>If Cardflow groups the scans as a match, <strong>Export</strong> → <strong>Spreadsheet or CRM</strong> gives you one contact row. Choose <strong>Scan log</strong> instead if you need a row for each scan. The log includes the text Cardflow read from the cards, so check it before sharing.</p>',
          '<p>For an address book, choose <strong>Phone contacts</strong> to download a vCard file.</p>',
          '<p>Cardflow reads and stores cards in your browser. Wait for <strong>Offline ready</strong> while you’re online if you’ll be scanning without a connection. Export before clearing site data or switching devices.</p>',
        ].join('\n'),
      },
    ],
    cta: 'Choose “Try a sample card” in an empty Cardflow session to test the CSV export.',
  },
]
