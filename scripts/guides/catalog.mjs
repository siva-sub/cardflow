import tutorials from './tutorials.mjs'
import compare from './compare.mjs'
import events from './events.mjs'
import features from './features.mjs'
import batch from './batch.mjs'
import language from './language.mjs'
import privacy from './private.mjs'
import install from './install.mjs'

export const hub = {
  slug: '',
  kind: 'phone',
  category: 'Field guides',
  share: 'From business card to contact',
  title: 'Business card scanning guides',
  seoTitle: 'Business Card Scanning Guides & Comparisons | Cardflow',
  description:
    'Compare free business card scanners, scan a stack of cards offline, check QR codes and save contacts to your phone or spreadsheet. Includes practice cards.',
}

// Keep page URLs independent of changes to the titles and short cover copy.
export const posts = [
  {
    ...tutorials[0],
    kind: 'phone',
    category: 'Getting started',
    share: 'Scan business cards for free on your phone',
  },
  { ...compare[0], kind: 'tools', category: 'Comparison', share: 'Cardflow, HubSpot or Live Text?' },
  {
    ...tutorials[1],
    kind: 'sheet',
    category: 'Spreadsheets',
    share: 'Business cards to Excel or Google Sheets',
  },
  { ...events[0], kind: 'vegas', category: 'Field notes', share: 'Scanning business cards at CES' },
  { ...events[1], kind: 'bay', category: 'Field notes', share: 'After Singapore FinTech Festival' },
  { ...tutorials[2], kind: 'files', category: 'Comparison', share: 'vCard or CSV for your contacts?' },
  {
    ...features,
    kind: 'features',
    category: 'Feature guide',
    share: 'QR codes and eight ways to export',
  },
  { ...batch[0], kind: 'batch', category: 'Batch scanning', share: 'Scan a stack of business cards' },
  { ...privacy[0], kind: 'local', category: 'Privacy', share: 'Scan offline without uploading cards' },
  {
    ...language[0],
    kind: 'language',
    category: 'Languages',
    share: 'English, Chinese and Korean name cards',
  },
  { ...install, kind: 'install', category: 'App setup', share: 'Install Cardflow for offline scanning' },
]
