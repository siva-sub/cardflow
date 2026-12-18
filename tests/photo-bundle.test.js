import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { csv, groups } from '../src/contacts.js'
import { photoBundle } from '../src/photo-bundle.js'

const sessions = [{ id: 'event', name: '=Expo' }]
const base = { fields: { email: 'sam@example.org' }, qr: [], sid: 'event' }
const list = groups([
  { ...base, id: 'old', time: 1, back: {} },
  { ...base, id: 'middle', time: 2 },
  {
    ...base,
    id: '../../new',
    time: 3,
    back: {},
    raw: 'private OCR',
    qr: ['@payload'],
    fields: {
      ...base.fields,
      name: 'Sam <script> & "Lee"',
      company: "O'Connor </h2><img src='//remote'>",
      notes: '=secret, note\nsecond line',
    },
  },
  { id: 'private', time: 4, fields: { name: '李' }, qr: ['ID payload'], identity: true },
])
const photos = [
  'photos/0001-01-front.jpg',
  'photos/0001-01-back.jpg',
  'photos/0001-02-front.jpg',
  'photos/0001-03-front.jpg',
  'photos/0001-03-back.jpg',
  'photos/0002-01-front.jpg',
]

async function unpack(blob) {
  assert.equal(blob.type, 'application/zip')
  return unzipSync(new Uint8Array(await blob.arrayBuffer()))
}

test('bundle preserves every grouped scan and appends paths to the guarded CRM rows', async () => {
  const plain = csv(list, sessions)
  const reads = []
  const bundle = await photoBundle(list, sessions, async (key) => {
    reads.push(key)
    return new Blob([Uint8Array.of(255, 216, reads.length, 255, 217)], { type: 'image/jpeg' })
  })
  const files = await unpack(bundle)
  assert.deepEqual(reads, ['../../new', '../../new:back', 'middle', 'old', 'old:back', 'private'])
  assert.deepEqual(Object.keys(files).sort(), ['contacts.csv', 'index.html', ...photos].sort())
  for (const [i, path] of photos.entries())
    assert.deepEqual(files[path], Uint8Array.of(255, 216, i + 1, 255, 217))

  const table = Buffer.from(files['contacts.csv']).toString()
  const [head, first, second] = plain.split('\r\n')
  assert.equal(
    table,
    [
      `${head},"Front photos","Back photos"`,
      `${first},"${photos[0]}\n${photos[2]}\n${photos[3]}","${photos[1]}\n${photos[4]}"`,
      `${second},"${photos[5]}",""`,
    ].join('\r\n'),
  )
  for (const value of ['=Expo', '=secret', '@payload']) assert.ok(table.includes("'" + value))
  assert.doesNotMatch(table, /ID payload|private OCR/)
  assert.equal(csv(list, sessions), plain)
})

test('offline index only embeds local photos, escaped headings and row references', async () => {
  const files = await unpack(await photoBundle(list, sessions, () => new Blob(['photo'])))
  const html = Buffer.from(files['index.html']).toString()
  assert.match(html, /Contact 1 · CSV row 2.*Sam &lt;script&gt; &amp; &quot;Lee&quot;/)
  assert.match(html, /O&#39;Connor &lt;\/h2&gt;&lt;img/)
  assert.match(html, /Contact 2 · CSV row 3.*李/)
  assert.doesNotMatch(html, /<script|private|secret|payload|example.org|=Expo|data:/i)
  const links = [...html.matchAll(/<a href="([^"]+)"><img src="([^"]+)"/g)]
  assert.deepEqual(
    links.map((m) => m.slice(1)),
    photos.map((path) => [path, path]),
  )
  assert.equal(html.match(/<img /g).length, photos.length)
})

test('larger photos are read in chunks, one side at a time', async () => {
  const pair = groups([{ ...base, id: 'pair', time: 5, back: {} }])
  const bytes = new Uint8Array(2 ** 20 + 1).fill(42)
  let consumed = 0
  class Front extends Blob {
    slice(start, end) {
      assert.ok(end - start < this.size)
      assert.equal(start, consumed)
      consumed = end
      return super.slice(start, end)
    }
  }
  const bundle = await photoBundle(pair, [], async (key) => {
    if (key === 'pair') return new Front([bytes])
    assert.equal(consumed, bytes.length)
    return new Blob(['back'])
  })
  assert.deepEqual((await unpack(bundle))[photos[0]], bytes)
})

test('missing or unreadable photos fail the whole export instead of dropping a side', async () => {
  for (const missing of [undefined, new Blob()]) {
    await assert.rejects(
      photoBundle(list, sessions, (key) => (key.endsWith(':back') ? missing : new Blob(['front']))),
      /Missing photo: photos\/0001-01-back.jpg/,
    )
  }
  await assert.rejects(
    photoBundle(list, sessions, () => Promise.reject(new Error('read failed'))),
    /read failed/,
  )
})

test('rejects classic ZIP overflows before reading photo bytes', async () => {
  const many = [{ members: Array(0xffff - 2).fill({}) }]
  await assert.rejects(photoBundle(many, sessions, assert.fail), /Too many photos/)
  const large = Object.defineProperty(new Blob(), 'size', { value: 0xffffffff - 100 })
  await assert.rejects(
    photoBundle(list, sessions, () => large),
    /Photos too large/,
  )
})
