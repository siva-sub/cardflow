import tutorials from './tutorials.mjs'
import compare from './compare.mjs'
import events from './events.mjs'

export const hub = {
  slug: '',
  kind: 'phone',
  category: 'Field guides',
  share: 'From business card to contact',
  title: 'Business card scanning guides',
  seoTitle: 'Business Card Scanning Guides & Comparisons | Cardflow',
  description:
    'Compare free business card scanners, save contacts on your phone and turn a stack of cards from CES or Singapore FinTech Festival into a follow-up list.',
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
]
