export default [
  {
    slug: 'chinese-korean-business-card-scanner',
    title: 'How to scan English, Chinese and Korean business cards',
    seoTitle: 'Scan English, Chinese and Korean Business Cards | Cardflow',
    description:
      'Scan a bilingual name card, recover a missing Chinese or Korean name and keep both spellings when you save the contact to your phone.',
    lead: 'For a Singapore name card with English on one side and Simplified Chinese or Korean on the other, leave Printed text on Auto and choose Front & back. Cardflow saves both sides together, but there’s only one Full name field. You can keep the second spelling in Notes.',
    sections: [
      {
        id: 'printed-text',
        title: 'Printed text settings for a mixed stack',
        body: [
          '<p>Open <strong>Settings → Printed text</strong>. I’d leave <strong>Auto · Latin, Chinese, Korean</strong> on for a mixed stack of visiting cards. Cardflow checks each line separately, so it can read an English job title below a name in Hangul.</p>',
          '<p>For English alone, choose <strong>Latin only · fastest</strong>. If Auto misses a name, try <strong>Chinese + Latin</strong> or <strong>Korean + Latin</strong>. Both still check for English. Chinese coverage is mainly Simplified, and horizontal print works best.</p>',
          '<p>In <strong>Front &amp; back</strong>, scan one side at a time, check the previews and tap <strong>Save both sides</strong>. If you’ve already saved the front, open that scan and tap <strong>+ Add back</strong>.</p>',
        ].join('\n'),
      },
      {
        id: 'missing-name',
        title: 'How to recover a missing name',
        body: [
          '<p>Tap the scan in <strong>Current session</strong>. In <strong>Review card</strong>, select the side with the name and expand <strong>Original OCR text</strong> if available. Compare the line with the card.</p>',
          '<ul><li>If the line is right, tap <strong>Pick text</strong>. Tap its box or choose the line from the list. Under <strong>Replace field</strong>, select <strong>Full name</strong> and tap <strong>Use text</strong>. This replaces the whole field. Clear any stray copy in <strong>Company</strong> or <strong>Job title</strong>.</li><li>If the line is wrong, change <strong>Printed text</strong> in Settings. Reopen the scan, select the same side and choose <strong>Original OCR text → Reread with current settings</strong>.</li></ul>',
          '<p>A surname printed alone can still go missing. Cardflow needs at least two Han or two Hangul characters on a line to accept a reading from the extra language check. If you can verify the spelling, type it directly into the field. Tap <strong>Save</strong> after editing.</p>',
        ].join('\n'),
      },
      {
        id: 'name-order',
        title: 'Which spelling goes in Full name?',
        body: [
          '<p>Follow the person’s preference. If you’re unsure how to address them, ask rather than guessing from the order of the words or their email address.</p>',
          '<div class="example"><h3>Two ways a name can get mixed up</h3>',
          '<p><strong>Lim Xin Yi / 林欣怡.</strong> Suppose the English side says Lim Xin Yi, but the contact says Xin Yi Lim. If she introduced herself as Lim Xin Yi, restore that order and spacing. Add 林欣怡 to Notes.</p>',
          '<p><strong>박서연 / Seo-yeon Park.</strong> Imagine the scanner puts 박서연 팀장 in Full name. Here 팀장 means team leader. Put it in Job title and keep 박서연 in Full name if that’s the form she uses. Copy Seo-yeon Park into Notes, hyphen included.</p></div>',
        ].join('\n'),
      },
      {
        id: 'try-it',
        title: 'Try two bilingual cards without using a real contact',
        body: [
          '<p>Download either fictional card. Leave <strong>Printed text</strong> on Auto, tap <strong>Add photos</strong> in Cardflow and select the image.</p>',
          '<div class="qr-pair"><figure><img width="1420" height="820" src="/guides/examples/chinese-card.png" alt="Lim Xin Yi printed in Chinese and English" loading="lazy"><figcaption><a href="/guides/examples/chinese-card.png" download>Download the Chinese sample</a></figcaption></figure><figure><img width="1420" height="820" src="/guides/examples/korean-card.png" alt="Seo-yeon Park printed in Korean and English" loading="lazy"><figcaption><a href="/guides/examples/korean-card.png" download>Download the Korean sample</a></figcaption></figure></div>',
          '<p>In our offline test with Cardflow 1.6.1 in Chromium, the first scan displayed <span lang="zh-Hans">林欣怡</span> and the second displayed Seo-yeon Park. Both cards had two spellings. Check which one made it into the contact before you search for it later.</p>',
        ].join('\n'),
      },
      {
        id: 'local-numbers',
        title: 'When to choose Singapore (+65)',
        body: [
          '<p>A visiting speaker from Seoul might give you a Singapore office number. <strong>Settings → Default country for local numbers</strong> controls how Cardflow formats and matches numbers without a country code. Choose <strong>Singapore (+65)</strong> if those numbers are Singaporean. A number beginning with +82 stays international.</p>',
          '<p>For a mixed batch from the <a href="/guides/singapore-fintech-festival-contacts/">Singapore FinTech Festival</a>, I’d choose <strong>Keep local numbers as printed</strong> and confirm missing country codes before calling.</p>',
          '<p>Both <a href="/guides/vcard-vs-csv/">vCard and CSV exports</a> can include Notes. Check what else you’ve written alongside the second spelling before sharing a file.</p>',
        ].join('\n'),
      },
    ],
    cta: 'Scan a bilingual card and check both spellings before you export.',
  },
]
