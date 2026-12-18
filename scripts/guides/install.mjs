export default {
  slug: 'install-cardflow',
  title: 'How to install Cardflow and scan business cards offline',
  seoTitle: 'Install Cardflow on iPhone, Android or Desktop | Offline Setup',
  description:
    'Add the Cardflow business card scanner to your Home Screen or desktop. See how to install the web app and test offline scanning before leaving Wi-Fi.',
  lead: 'Install the scanner at app.cardflow.work, not the page you’re reading. Cardflow is a free web app. You can use it in a browser or give it a Home Screen icon, then scan business cards offline after the first setup.',
  sections: [
    {
      id: 'start',
      title: 'Which page should I install?',
      body: [
        '<p><a href="https://app.cardflow.work/" data-launch="install">Open the Cardflow scanner</a> in your regular browser. Look for <strong>Start camera</strong> and <strong>Current session</strong>. If you see a page of instructions instead, you’re still on the website. Installing that page won’t give you an offline scanner.</p>',
        '<p>To scan pictures you already have on your phone, tap <strong>Add photos</strong> on the <strong>Scanner</strong> tab. Select one or more images from your photo library or files.</p>',
        '<aside class="tip"><strong>Already scanned some cards?</strong> Export them from the original browser first. A Home Screen app can have its own storage. Opening an empty session there doesn’t mean your previous scans are gone.</aside>',
      ].join('\n'),
    },
    {
      id: 'iphone',
      title: 'iPhone and iPad: add Cardflow to the Home Screen',
      body: [
        '<ol><li>Open <strong>app.cardflow.work</strong> in Safari. Tap <strong>Share</strong>. On some layouts it’s under the menu button.</li><li>Scroll to <strong>Add to Home Screen</strong>. If you see <strong>Open as Web App</strong>, leave it on. Tap <strong>Add</strong>.</li><li>Return to the Home Screen and open the new Cardflow icon while you’re still online.</li></ol>',
        '<p>If the option is missing, <a href="https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios">Apple’s instructions for Safari</a> show how to add it under <strong>Edit Actions</strong>. You can also open <strong>Settings → Add to Home Screen</strong> inside Cardflow for a reminder.</p>',
      ].join('\n'),
    },
    {
      id: 'android',
      title: 'Android: install from Chrome',
      body: [
        '<p>Open the scanner in Chrome. If Cardflow offers <strong>Install app</strong>, tap it, then <strong>Install Cardflow</strong>. Confirm the browser prompt. If you chose <strong>Not now</strong> earlier, check Cardflow’s Settings for the install option.</p>',
        '<p>In <a href="https://support.google.com/chrome/answer/9658361?hl=en&amp;co=GENIE.Platform%3DAndroid">Chrome’s menu</a>, look for <strong>Add to Home screen → Install</strong> or <strong>Install app</strong>. If you only see an option for a shortcut, it may open a browser tab. You can still scan in that tab.</p>',
        '<div class="qr-pair install-examples"><figure><img src="/images/guides/install-apple.webp" width="375" height="812" loading="lazy" alt="Cardflow’s Safari help panel, showing the Share and Add to Home Screen steps."><figcaption>On an iPhone, Cardflow shows the steps. You add the icon in Safari.</figcaption></figure><figure><img src="/images/guides/install-native.webp" width="375" height="812" loading="lazy" alt="The Install Cardflow panel with Install Cardflow and Not now buttons."><figcaption>When your browser offers installation, you can start it inside Cardflow.</figcaption></figure></div>',
      ].join('\n'),
    },
    {
      id: 'desktop',
      title: 'Windows, Mac and Chromebook',
      body: [
        '<p>In <a href="https://support.google.com/chrome/answer/9658361?hl=en&amp;co=GENIE.Platform%3DDesktop">desktop Chrome</a>, look for the install icon in the address bar or choose <strong>Cast, save, and share → Install page as app</strong> from the menu. In Safari on macOS Sonoma or later, choose <a href="https://support.apple.com/en-us/104996">File → Add to Dock</a>.</p>',
        '<p>No webcam? Choose <strong>Add photos</strong> or drag one or more image files from a folder and drop them anywhere on the <strong>Scanner</strong> tab when no dialog is open. Cardflow reads the photos on your computer. You can then <a href="/guides/business-cards-to-excel-google-sheets/">export a spreadsheet</a>.</p>',
      ].join('\n'),
    },
    {
      id: 'offline',
      title: 'Will it work without Wi-Fi?',
      body: [
        '<p>The icon tells you how to open Cardflow. The <strong>Offline ready</strong> message tells you when this copy has the files it needs. Check both before you leave for a conference.</p>',
        '<ol><li>Open Cardflow from the new icon while connected. Wait for <strong>Offline ready</strong>.</li><li>Switch off Wi-Fi and mobile data. Close Cardflow, then open it again from the icon.</li><li>In an empty session, tap <strong>Try a sample card</strong>. Look for Maya Chen, then choose <strong>Export → Phone contacts</strong>. You can check the file without importing the contact.</li></ol>',
        '<p>If the app won’t reopen, reconnect and let setup finish. Don’t clear browser storage to fix it. That can remove your scans. Here’s <a href="/guides/offline-business-card-scanner/">where Cardflow stores them</a>.</p>',
      ].join('\n'),
    },
  ],
  cta: 'Open the scanner on the device you’ll use, then check for Offline ready.',
}
