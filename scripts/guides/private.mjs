export default [
  {
    slug: 'offline-business-card-scanner',
    title: 'How to scan business cards offline without uploading them',
    seoTitle: 'Free Offline Business Card Scanner, No Login | Cardflow',
    description:
      'Test Cardflow offline with two fictional cards. See where your browser saves scans and what changes when you import contacts into a cloud account.',
    lead: 'At a career fair, you can scan a candidate’s business card without uploading the photo or contact details. Open Cardflow online first and wait for Offline ready. Then disconnect and scan in the same browser. It’s free and you don’t need a login.',
    sections: [
      {
        id: 'what-goes-online',
        title: 'What goes online?',
        body: [
          '<p>In Cardflow, <strong>Add photos</strong> opens a file picker. Your browser reads the photo on the device, so you can choose a saved image even in airplane mode.</p>',
          '<div class="table-scroll" tabindex="0" role="region" aria-label="Network use at each step"><table><caption>From setup to your recruiting database</caption><thead><tr><th scope="col">Step</th><th scope="col">What happens to the data</th></tr></thead><tbody>',
          '<tr><th scope="row">First setup online</th><td>The browser downloads the scanner and its text and QR readers. The host receives request details such as your IP address.</td></tr>',
          '<tr><th scope="row">Offline scan</th><td>The browser saves the card image and contact details on this device. You can review them and download a file offline.</td></tr>',
          '<tr><th scope="row">Cloud import</th><td>When you import that file into an online recruiting system, you send the details to that service.</td></tr></tbody></table></div>',
          '<p>Cardflow is <a href="https://github.com/siva-sub/cardflow">open source under AGPL-3.0</a>. The public homepage offers <a href="https://cardflow.work/privacy/">optional analytics</a>. The scanner doesn’t load Google Analytics or Microsoft Clarity.</p>',
        ].join('\n'),
      },
      {
        id: 'offline-test',
        title: 'Try the two-card test before the fair',
        body: [
          '<p>Can you still read a card if the venue Wi-Fi drops? We disconnected Chromium after setting up Cardflow 1.6.1 on December 18, 2026. One photo gave us two contacts. Here’s how to check your own device.</p>',
          '<ol><li>While online, download the <a href="https://cardflow.work/guides/scan-business-cards-free/#two-cards">photo of two fictional cards</a> to the device you’ll use at the fair.</li>',
          '<li>Open the scanner. Once you see <strong>Offline ready</strong>, disconnect from the internet and reload the scanner in that browser.</li>',
          '<li>If <strong>Current session</strong> already contains scans, choose <strong>New session → Start session</strong>. Tap <strong>Add photos</strong> and select the saved photo.</li>',
          '<li>Look for Maya Chen and Alex Lee. Tap <strong>Export</strong> in that session to check the count of unique contacts without downloading a file.</li></ol>',
          '<p>If the scanner won’t reopen offline, reconnect and check the status. <strong>Online mode</strong> means you can’t count on offline access yet.</p>',
        ].join('\n'),
      },
      {
        id: 'saved-copies',
        title: 'Which copies will you leave behind?',
        body: [
          '<p>Cardflow keeps sessions, contact details and card images in IndexedDB, the browser’s local database. On a shared laptop, don’t rely on closing the tab to erase them. Even after you start a new session, a colleague using the same browser profile can open the previous one under <strong>Sessions</strong>.</p>',
          '<p>For a handoff, I’d use <strong>Export → Spreadsheet or CRM</strong> unless the hiring team needs the photos. Check the Notes and QR data columns before sharing the CSV. Does everyone on the hiring team need your interview notes? Save the file outside synced folders if it needs to stay local.</p>',
          '<p>Verify your export before clearing site data. To remove one scan, open the card, tap the trash icon and confirm <strong>Delete</strong>. That leaves the original photo you selected, any downloads and any contacts you already imported.</p>',
        ].join('\n'),
      },
    ],
    cta: 'Try the two-card photo offline on the device you’ll take to the fair.',
  },
]
