export default [
  {
    slug: 'bulk-scan-business-cards',
    title: 'How to scan a box of business cards for free',
    seoTitle: 'How to Bulk Scan Business Cards for Free | Cardflow',
    description:
      'Scan several business cards in one photo or upload a batch from your phone. Check for missed cards and tell a missing scan from a grouped CSV row.',
    lead: 'Cardflow can scan several business cards in one photo or read a batch of photos from your phone for free. Count out a small stack first. Keep it on the table until you can match each card to a saved scan. Even a perfect count can hide a missed card.',
    sections: [
      {
        id: 'one-photo',
        title: 'How many cards should go in one photo?',
        body: [
          '<p>I’d start with two. Lay them flat on a plain surface with a gap between them. If you have to back up so far that you can’t read one card’s email address in the photo, photograph that card separately.</p>',
          '<p>Choose <strong>New session</strong> and give the stack a name you can write on a paper band around it. Tap <strong>Start camera</strong>. With <strong>Layout → Auto detect</strong> and <strong>Auto capture</strong> on, look for a green outline around each card.</p>',
          '<p>You can see <strong>Saved</strong> after just one card. Check the photos in <strong>Current session</strong> before you clear the table. You can also <a href="https://cardflow.work/guides/scan-business-cards-free/#two-cards">try a two-card photo</a> without using the camera.</p>',
        ].join('\n'),
      },
      {
        id: 'phone-photos',
        title: 'Already have the photos on your phone?',
        body: [
          '<p>Choose <strong>Layout</strong> first. Cardflow applies it to every photo in the batch. For four separate close-ups, use <strong>One card</strong>. The <strong>Four cards</strong> option divides <em>each image</em> into two rows and two columns. For a mix of single cards and groups with gaps, use <strong>Auto detect</strong>.</p>',
          '<p>On your phone, tap <strong>Add photos</strong> and select one or more images from your photo library or files.</p>',
          '<p>On a computer, choose <strong>Add photos</strong> or drag and drop one or more image files anywhere on the <strong>Scanner</strong> tab. Close any open dialog first.</p>',
          '<p>If one card is missing from a group, crop a copy of the photo around it and add just that copy.</p>',
        ].join('\n'),
      },
      {
        id: 'overlap',
        title: 'When the cards touch or overlap',
        body: [
          '<p>If you still have the cards, spread them apart. For a photo you can’t retake, choose <strong>Layout → Overlap</strong> before you add it. With the camera, this mode turns off automatic capture, so tap the shutter.</p>',
          '<p>In <strong>Review cards</strong>, select only the crops that show one person’s details, then save your selection. An unchecked card won’t appear in the session. If another card covers the last digits of a phone number, no crop can recover them.</p>',
        ].join('\n'),
      },
      {
        id: 'missing-row',
        title: 'Which file will tell me what went missing?',
        body: [
          '<p>Tap <strong>Export</strong> in the session. The first number counts scans. The second counts contacts. Compare them with the paper stack before you decide what to rescan.</p>',
          '<div class="example"><h3>Two ways to get eleven contacts from twelve cards</h3>',
          '<p><strong>Eleven scans, eleven contacts.</strong> Open the scan log and tick off each physical card. If the missing one is a dark card on a dark desk, try it alone against a white sheet of paper.</p>',
          '<p><strong>Twelve scans, eleven contacts.</strong> Look for two rows with the same <strong>Contact #</strong> in the scan log. Compare the photos. You might have two cards from the same person, one with their direct line and one with the office number. Keep both if the details are useful.</p></div>',
          '<p><strong>Scan log</strong> gives you the individual readings. Choose <strong>Spreadsheet or CRM</strong> for one row per contact. When you <a href="/guides/business-cards-to-excel-google-sheets/">open the CSV in Excel or Google Sheets</a>, check the <strong>Source count</strong> column for grouped scans.</p>',
        ].join('\n'),
      },
    ],
    cta: 'Scan two cards together and check both photos in Current session.',
  },
]
