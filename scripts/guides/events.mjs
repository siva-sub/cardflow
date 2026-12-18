export default [
  {
    slug: 'ces-business-cards',
    title: 'How to scan business cards offline at CES in Las Vegas',
    seoTitle: 'Scan CES business cards offline in Las Vegas | Cardflow',
    description:
      'Test offline scanning before CES, split business cards into batches by venue and spot a missing contact even when your scan count looks right.',
    lead: 'Keep the cards from West Hall separate from the ones you pick up at Eureka Park. Start a new Cardflow session when you change venues. If you find a missing email that evening, you’ll only have one small stack to check.',
    sections: [
      {
        id: 'offline-test',
        title: 'Try one card in airplane mode',
        body: [
          '<p>Use the phone you’ll carry at CES. If you plan to install Cardflow, do that first. The installed app and your browser can have separate storage, so run the test in whichever one you’ll use on the show floor.</p>',
          '<ol>',
          '<li>Open the scanner while you’re online. Wait for <strong>Offline ready</strong>.</li>',
          '<li>Tap <strong>Start camera</strong> and allow camera access. Switch on airplane mode and check that Wi-Fi is off too.</li>',
          '<li>Scan your own business card. With auto capture on, hold it steady until you see <strong>Saved</strong>. Open the scan and check that you can read your email address in the photo and in the Email field.</li>',
          '<li>Reopen the scanner while you’re still offline. Look for your card in <strong>Current session</strong> before you reconnect.</li>',
          '</ol>',
        ].join('\n'),
      },
      {
        id: 'venue-batches',
        title: 'An envelope for each session',
        body: [
          '<p>For a morning of mobility demos in <a href="https://www.ces.tech/explore-ces/maps-and-locations/lvcc-campus/">West Hall at the Las Vegas Convention Center</a>, tap <strong>New session</strong>, enter <em>CES Day 1 LVCC West</em> and tap <strong>Start session</strong>. That leaves your test card behind.</p>',
          '<p>Put the same label on an envelope. If there’s nowhere to lay out the cards, slip them in and scan them at the next table. Leave a gap between cards so you can see a green outline around each one.</p>',
          '<p>Before heading to <a href="https://www.ces.tech/explore-ces/maps-and-locations/venetian-campus/">Eureka Park on the Venetian campus</a>, count the paper cards and write the total on the envelope. When you collect your first card there, start a fresh session called <em>CES Day 1 Eureka Park</em>.</p>',
          '<aside class="tip"><strong>A stray card from West Hall:</strong> Once you’ve scanned cards in both batches, you can switch between them. Open <strong>Sessions</strong>, choose West Hall and tap <strong>Resume</strong> to add the card. Switch back to Eureka Park the same way.</aside>',
        ].join('\n'),
      },
      {
        id: 'missing-contact',
        title: 'Six cards, six scans, five contacts',
        body: [
          '<p>Suppose the West Hall envelope holds six cards from six different people. You open that session and tap <strong>Export</strong>. The preview shows six scans but only five unique contacts.</p>',
          '<p>Choose <strong>Spreadsheet or CRM</strong>. In the CSV, look for a <strong>Source count</strong> of 2. Search <strong>Contacts</strong> for that row’s email address, tap the result and compare the two West Hall scans. In this example, both photos show the same battery supplier’s card.</p>',
          '<p>Set aside one paper card for each row in the file. The connector supplier’s card is left over. Resume West Hall, scan that card and check the details. Export again. This time you want seven scans and six unique contacts.</p>',
          '<p>If the photos show different people, check both email addresses before scanning anything else. A misread address can make two cards look like a match.</p>',
        ].join('\n'),
      },
    ],
    cta: 'Set up Cardflow on your phone for an offline test before CES.',
  },
  {
    slug: 'singapore-fintech-festival-contacts',
    title: 'From business cards to follow-up emails at Singapore FinTech Festival',
    seoTitle: 'Singapore FinTech Festival: Cards to Follow-Up | Cardflow',
    description:
      'Scan business cards at Singapore FinTech Festival, save meeting notes and send a useful follow-up. See two sample emails and a team handoff.',
    lead: 'A business card can tell you who you met at Singapore FinTech Festival. It won’t remind you which person wanted a sample report. Scan each card in Cardflow, then add the question you promised to answer while it’s still fresh.',
    sections: [
      {
        id: 'capture',
        title: 'When the next meeting is about to start',
        body: [
          '<p>Before your first meeting, tap <strong>New session</strong> and name it after the day and meeting area, for example <em>SFF Wednesday, Hall 4</em>. That keeps the morning’s cards together if you have to put your phone away.</p>',
          '<p>For a card with a code on the back, choose <strong>Front &amp; back</strong>. If you’re already walking to the next table, put the card in a separate pocket for unscanned cards. Check the last name in <strong>Current session</strong> before you move it to the scanned pile.</p>',
        ].join('\n'),
      },
      {
        id: 'meeting-note',
        title: 'What did you promise to send?',
        body: [
          '<p>The 2026 festival programme lists <a href="https://www.fintechfestival.sg/networking">15-minute SFF MeetUp appointments</a> in Halls 4 and 5 at <a href="https://www.fintechfestival.sg/venue">Singapore EXPO</a>. Leave yourself a minute at the end to agree on what you’ll send.</p>',
          '<p>Suppose Mei wants to know how her finance team could match two refunds to one sale. Before you part, ask where she’d like the example sent. If she points to her work address, scan the card, open the saved scan and check <strong>Email</strong> against the print.</p>',
          '<p>Open the scan. In <strong>Notes</strong>, “payments demo” won’t tell you what to do on Monday. Try <em>Mei: email a sample report with two refunds against one sale. Check whether the original sale reference appears on both rows.</em> Tap <strong>Save</strong>.</p>',
        ].join('\n'),
      },
      {
        id: 'sample-reply',
        title: 'Give the reader something they can check',
        body: [
          '<p>Check your own report first. If it includes the original sale reference, you could send a reply like this one, with made-up amounts and IDs.</p>',
          '<div class="example">',
          '<h3>Subject: SFF demo — two refunds on one sale</h3>',
          '<p>Hi Mei, you asked how to match partial refunds when they arrive on different days. Here are two sample rows for a sale of S$100:</p>',
          '<ul><li>Monday: refund R41, S$20, original sale P82</li><li>Tuesday: refund R52, S$15, original sale P82</li></ul>',
          '<p>Filter the original sale column for P82 and add the two amounts. That gives you S$35 in refunds. Each refund also has its own ID in case you need to look up just one.</p>',
          '</div>',
          '<p>If that was the whole request, I’d end the email there. A calendar link gives Mei another decision to make.</p>',
        ].join('\n'),
      },
      {
        id: 'handoff',
        title: 'When a colleague has the answer',
        body: [
          '<p>Say you can’t confirm which columns appear in the export. Ask your reporting specialist the technical question first. They can check the sample without Mei’s details or a screenshot of a customer transaction.</p>',
          '<div class="example">',
          '<h3>Subject: SFF follow-up — checking the refund columns</h3>',
          '<p>Hi Mei, the demo showed both refunds under one sale, but I’m checking whether the CSV carries that reference too. I’ll send you a sample by Tuesday afternoon, Singapore time. Would you like me to introduce you to Priya, who works on the report?</p>',
          '</div>',
          '<p>Make the introduction only if Mei says yes. Either way, you still owe her the sample. If your team tracks promises in a spreadsheet, <strong>Export → Follow-up tracker</strong> downloads a CSV. Put your name in <strong>Owner</strong> and Tuesday’s date in <strong>Follow up on</strong>.</p>',
          '<p>The file includes phone numbers and notes when present. Send Priya just the task: “Could you run two partial refunds against a test sale and check whether the sale ID appears on both rows? I need the sample by Tuesday morning.”</p>',
        ].join('\n'),
      },
    ],
    cta: 'Scan an SFF card and write the question you promised to answer in Notes.',
  },
]
