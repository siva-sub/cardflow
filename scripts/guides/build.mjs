import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { csv, groups, vCards } from '../../src/contacts.js'
import { followUp } from '../../src/outputs.js'
import { hub, posts } from './catalog.mjs'

const site = 'https://cardflow.work'
const published = '2026-12-18'
const pages = [hub, ...posts]
const route = (a) => '/guides/' + (a.slug ? a.slug + '/' : '')
const url = (a) => site + route(a)
const cover = (a) => '/images/guides/' + (a.slug || 'index')
const escape = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const home = await readFile('site/index.html', 'utf8')
const header = home
  .match(/<header class="masthead">[\s\S]*?<\/header>/)[0]
  .replaceAll('href="#', 'href="/#')
  .replace('href="/guides/"', 'href="/guides/" aria-current="location"')
const footer = home
  .match(/<footer class="wrap foot">[\s\S]*?<\/footer>/)[0]
  .replaceAll('href="#', 'href="/#')
  .replace(/ *<button[^>]*data-privacy-settings.*?<\/button>\n/, '')
const button = home.match(/<a class="action" data-launch="hero".*?<\/a>/)[0]

async function save(path, content) {
  await mkdir(dirname(path), { recursive: true })
  if (process.argv.includes('--check')) {
    if ((await readFile(path, 'utf8')) !== content)
      throw Error(`Rebuild outdated ${path} with npm run guides`)
  } else await writeFile(path, content)
}

if (process.argv.includes('--art')) {
  const { draw } = await import('./art.mjs')
  await draw(pages)
}

const topics = {
  install: ['Cardflow web app', 'Home Screen', 'Offline setup'],
  phone: ['Free business card scanner', 'iPhone', 'Android'],
  tools: ['Cardflow', 'HubSpot', 'Apple Live Text'],
  sheet: ['Microsoft Excel', 'Google Sheets', 'CSV'],
  files: ['vCard', 'CSV', 'Google Contacts'],
  bay: ['Singapore FinTech Festival', 'Follow-up emails'],
  vegas: ['CES Las Vegas', 'Offline scanning'],
  features: ['Business card OCR', 'QR codes', 'Contact exports'],
  batch: ['Batch scanning', 'Duplicate contacts'],
  local: ['Offline OCR', 'On-device privacy'],
  language: ['Simplified Chinese', 'Korean', 'Bilingual name cards'],
}

function schema(a) {
  const brand = {
    '@id': site + '/#project',
    '@type': 'Organization',
    name: 'Cardflow',
    url: site + '/',
    logo: site + '/images/apple.png',
  }
  const details = a.slug
    ? {
        '@type': 'BlogPosting',
        headline: a.title,
        about: {
          '@id': site + '/#scanner',
          '@type': 'WebApplication',
          name: 'Cardflow',
          url: 'https://app.cardflow.work/',
        },
        author: brand,
        publisher: brand,
        articleSection: a.category,
        keywords: topics[a.kind],
        datePublished: published,
        mainEntityOfPage: url(a),
        isAccessibleForFree: true,
        isPartOf: { '@id': url(hub) },
        citation: [
          ...new Set(
            a.sections
              .flatMap((s) =>
                Array.from(s.body.matchAll(/href="(https:[^"]+)"/g), (m) =>
                  m[1].replaceAll('&amp;', '&'),
                ),
              )
              .filter((href) => new URL(href).hostname !== 'app.cardflow.work'),
          ),
        ],
      }
    : {
        '@type': 'CollectionPage',
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: posts.map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: p.title,
            url: url(p),
          })),
        },
      }
  if (details.citation?.length === 0) delete details.citation
  const trail = [
    ['Cardflow', site + '/'],
    ['Guides', url(hub)],
  ]
  if (a.slug) trail.push([a.title, url(a)])
  return JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': [
        {
          ...details,
          '@id': url(a) + (a.slug ? '#article' : ''),
          name: a.title,
          description: a.description,
          url: url(a),
          inLanguage: 'en',
          image: site + cover(a) + '.jpg',
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: trail.map(([name, item], i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name,
            item,
          })),
        },
      ],
    },
    null,
    2,
  ).replaceAll('<', '\\u003c')
}

function head(a) {
  const image = site + cover(a) + '.jpg'
  const title = escape(a.title),
    desc = escape(a.description),
    alt = escape(`Cardflow guide: ${a.share}`)
  return [
    `<!doctype html><html lang="en"><head>`,
    `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">`,
    `<title>${escape(a.seoTitle)}</title><meta name="description" content="${desc}">`,
    `<link rel="canonical" href="${url(a)}"><meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large">`,
    `<meta property="og:type" content="${a.slug ? 'article' : 'website'}"><meta property="og:locale" content="en_US">`,
    `<meta property="og:site_name" content="Cardflow"><meta property="og:url" content="${url(a)}">`,
    `<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">`,
    `<meta property="og:image" content="${image}"><meta property="og:image:secure_url" content="${image}">`,
    `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
    `<meta property="og:image:type" content="image/jpeg"><meta property="og:image:alt" content="${alt}">`,
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${image}">`,
    `<meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${desc}"><meta name="twitter:image:alt" content="${alt}">`,
    a.slug
      ? `<meta name="author" content="Cardflow"><meta property="article:published_time" content="${published}"><meta property="article:section" content="${a.category}">`
      : '',
    ...(topics[a.kind] || []).map((tag) => `<meta property="article:tag" content="${escape(tag)}">`),
    `<link rel="icon" type="image/png" sizes="192x192" href="/favicon.png"><link rel="apple-touch-icon" href="/images/apple.png">`,
    `<link rel="alternate" type="application/rss+xml" title="Cardflow guides" href="/guides/feed.xml">`,
    `<link rel="preload" as="font" type="font/woff2" href="/images/dm-sans.woff2" crossorigin>`,
    `<link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/guides.css">`,
    `<script type="application/ld+json">${schema(a)}</script>`,
    `</head><body><a class="skip" href="#main">Skip to content</a>`,
    header,
  ].join('\n')
}

function art(a, lazy = false) {
  return `<img class="guide-art" width="960" height="600" src="${cover(a)}.webp" ${lazy ? 'loading="lazy"' : ''} alt="">`
}
function minutes(a) {
  const words = a.sections
    .map((s) => s.body)
    .join(' ')
    .replace(/<[^>]+>/g, ' ')
    .split(/\s+/).length
  return `${Math.ceil(words / 205)} min read`
}
function tiles(list, level = 3) {
  return (
    `<div class="guide-grid">` +
    list
      .map((a, i) =>
        [
          `<a class="tile" href="${route(a)}">`,
          art(a, level === 3 || i > 1),
          `<div class="tile-meta"><span>${a.category}</span> · ${minutes(a)}</div>`,
          `<h${level}>${escape(a.title)}</h${level}>`,
          `</a>`,
        ].join('\n'),
      )
      .join('\n') +
    '</div>'
  )
}

function suggestions(title, items) {
  return [
    `<section class="wrap reading-list" aria-label="${title}">`,
    `<div class="guide-title"><h2>${title}</h2><a class="more" href="/guides/">All guides <span aria-hidden="true">→</span></a></div>`,
    tiles(items),
    `</section>`,
  ].join('\n')
}

function invitation(message) {
  return `<section class="wrap invitation"><div><h2>Try Cardflow for free</h2><p>${escape(message)}</p></div>${button}</section>`
}
function library() {
  const focus = posts.find((a) => a.kind === 'features')
  return [
    `<main class="wrap library" id="main"><p class="eyebrow">Cardflow guides</p>`,
    `<h1>${hub.title}</h1>`,
    `<p class="intro"><a href="/guides/install-cardflow/">Install Cardflow for offline use</a>, practise on sample cards or sort out the stack you brought home from a conference.</p>`,
    `<a class="tile featured-guide" href="${route(focus)}">${art(focus)}<div><p class="eyebrow">${focus.category}</p><h2>${escape(focus.title)}</h2><p>${escape(focus.description)}</p><span>Read the guide →</span></div></a>`,
    tiles(
      posts.filter((a) => a !== focus && a.kind !== 'install'),
      2,
    ),
    `</main>`,
    invitation('Try a sample card or use your own photo. No account needed.'),
  ].join('\n')
}

function article(a) {
  const links = {
    phone: ['batch', 'tools', 'files'],
    tools: ['phone', 'local', 'features'],
    sheet: ['files', 'batch', 'features'],
    files: ['phone', 'features', 'sheet'],
    bay: ['language', 'sheet', 'vegas'],
    vegas: ['local', 'bay', 'batch'],
    batch: ['sheet', 'features', 'vegas'],
    language: ['bay', 'files', 'phone'],
    local: ['install', 'vegas', 'tools'],
    features: ['install', 'batch', 'language'],
    install: ['phone', 'local', 'features'],
  }
  return [
    `<main id="main"><article>`,
    `<header class="wrap story-head"><div>`,
    `<nav aria-label="Breadcrumb"><a href="/">Cardflow</a> / <a href="/guides/">Guides</a> / ${a.category}</nav>`,
    `<h1>${escape(a.title)}</h1><p class="intro">${escape(a.lead)}</p>`,
    `<p class="byline">By Cardflow · <time datetime="${published}">18 December 2026</time> · ${minutes(a)}</p>`,
    `</div>`,
    art(a),
    `</header>`,
    `<div class="wrap story-body">`,
    `<nav aria-label="Article contents"><strong>In this guide</strong>`,
    ...a.sections.map((s) => `<a href="#${s.id}">${escape(s.title)}</a>`),
    `<a class="more" href="https://app.cardflow.work/" data-launch="contents">Open scanner <span aria-hidden="true">↗</span></a></nav>`,
    `<div class="prose">`,
    ...a.sections.map(
      (s) => `<section><h2 id="${s.id}">${escape(s.title)}</h2>
${s.body}
</section>`,
    ),
    `</div></div>`,
    invitation(a.cta),
    `</article>`,
    suggestions(
      'Keep reading',
      links[a.kind].map((kind) => posts.find((p) => p.kind === kind)),
    ),
    `</main>`,
  ].join('\n')
}

for (const a of pages) {
  await save(
    `site${route(a)}index.html`,
    [head(a), a.slug ? article(a) : library(), footer, '</body></html>', ''].join('\n'),
  )
}
const featured = suggestions('Business card scanning guides', [posts[0], posts[3], posts[4]])
await save(
  'site/index.html',
  home.replace(
    /<!-- guides:start -->[\s\S]*?<!-- guides:end -->/,
    `<!-- guides:start -->\n${featured}\n    <!-- guides:end -->`,
  ),
)

await save(
  'site/sitemap.xml',
  [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...[site + '/', site + '/privacy/', ...pages.map(url)].map(
      (loc) => `  <url><loc>${loc}</loc><lastmod>${published}</lastmod></url>`,
    ),
    '</urlset>',
    '',
  ].join('\n'),
)

await save(
  'site/guides/feed.xml',
  [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>`,
    `<title>Cardflow guides</title><link>${url(hub)}</link><description>${escape(hub.description)}</description><language>en</language>`,
    `<atom:link href="${url(hub)}feed.xml" rel="self" type="application/rss+xml"/>`,
    ...posts.map(
      (a) =>
        `<item><title>${escape(a.title)}</title><link>${url(a)}</link><guid>${url(a)}</guid><description>${escape(a.description)}</description><pubDate>${new Date(published).toUTCString()}</pubDate></item>`,
    ),
    '</channel></rss>',
    '',
  ].join('\n'),
)

await save(
  'site/llms.txt',
  [
    '# Cardflow',
    '',
    '> Cardflow (cardflow.work) is a free business card scanner for phones and computers. It runs in the browser or as an installed web app. It reads print and QR codes on the device, with no sign-up.',
    '',
    'Install from app.cardflow.work, not the information site. Open the scanner online and wait for Offline ready before disconnecting. Scans stay in the browser or installed app that made them. Check OCR results before exporting; cards do not sync to an address book automatically.',
    '',
    '## Product',
    '',
    `- [Cardflow](${site}/): Features, setup and export options.`,
    '- [Open scanner](https://app.cardflow.work/): Interactive web app. Requires JavaScript and browser storage.',
    '- [Worked example](https://cardflow.work/guides/scan-business-cards-free/#two-cards): Repeat the offline scan with a downloadable image of two fictional cards.',
    `- [Privacy](${site}/privacy/): Storage, consent and limits of analytics.`,
    '',
    '## Guides and comparisons',
    '',
    `- [All guides](${url(hub)}): Illustrated scanner tutorials and comparisons.`,
    ...posts.map((a) => `- [${a.title}](${url(a)}): ${a.description}`),
    '',
    '## Optional',
    '',
    `- [Guide updates](${url(hub)}feed.xml): RSS feed.`,
    '',
  ].join('\n'),
)

// Keep both samples in sync with the actual scanner exports. All records are fictional.
const input = await readFile('docs/images/test-cards.png')
const output = 'site/guides/examples/two-business-cards.png'
if (process.argv.includes('--check')) {
  if (!input.equals(await readFile(output)))
    throw Error('The example image does not match the tested input')
} else {
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, input)
}
const examples = [
  {
    name: 'Maya Chen',
    company: 'Northline Studio',
    email: 'maya@northline.example',
    phone: '+1 415 555 0126',
  },
  {
    name: 'Maya Chen',
    company: 'Northline Studio',
    email: 'maya@northline.example',
    phone: '+1 415 555 0149',
  },
  { name: 'Alex Rossi', company: 'Example Works', email: 'alex@works.example', phone: '+1 212 555 0127' },
].map((fields, i) => ({ fields, time: Date.parse(published) + 60000 * i, sid: i % 2, qr: [] }))
const sample = groups(examples, 'US')
const sessions = [
  { id: 0, name: 'Demo morning' },
  { id: 1, name: 'Demo afternoon' },
]
await save('site/guides/examples/contacts.csv', csv(sample, sessions))
await save('site/guides/examples/follow-up.csv', followUp(sample, sessions))
await save('site/guides/examples/contacts.vcf', vCards(sample))
