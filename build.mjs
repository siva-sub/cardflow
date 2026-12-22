import { build, context } from 'esbuild'
import { copyFile, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import QRCode from 'qrcode'

const serve = process.argv.includes('--serve')
const { version: release } = JSON.parse(await readFile('package.json', 'utf8'))
await mkdir('dist', { recursive: true })
await cp('public', 'dist', { recursive: true })
await copyFile('site/favicon.ico', 'dist/favicon.ico')
await cp('models/paddle', 'dist', { recursive: true })
await copyFile('models/fields/fields.onnx', 'dist/fields.onnx')
// Card segmentation models: cards.onnx plus any live/candidate export kept in
// models/segments (for example cards-live320.onnx). The service worker and
// deployment check pick up every file copied here.
const segmentModels = (await readdir('models/segments')).filter((file) => file.endsWith('.onnx')).sort()
for (const file of segmentModels) await copyFile(`models/segments/${file}`, `dist/${file}`)
for (const file of (await readdir('dist')).filter((f) => /^cards.*\.onnx$/.test(f)))
  if (!segmentModels.includes(file)) await rm(`dist/${file}`)
const ort = 'node_modules/onnxruntime-web/dist/'
for (const file of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  await copyFile(ort + file, `dist/${file}`)
}
for (const file of ['rec.onnx', 'det.onnx', 'orient.onnx', 'meta.json'])
  await copyFile(`models/indra-tiny/${file}`, `dist/${file}`)
await copyFile('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', 'dist/zxing_reader.wasm')
await copyFile(
  'node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2',
  'dist/dm-sans.woff2',
)
const licenses = [
  'preact',
  'lucide-preact',
  'zxing-wasm',
  '@fontsource-variable/dm-sans',
  '@quannqit/doc-scanner',
  'libphonenumber-js',
  'fflate',
]
const notices = [
  'LICENSE',
  'notices/onnxruntime.txt',
  'node_modules/qrcode/license',
  'node_modules/dijkstrajs/LICENSE.md',
  ...licenses.map((name) => `node_modules/${name}/LICENSE`),
  'node_modules/libphonenumber-js/LICENSE.Apache',
  'models/indra-tiny/LICENSE',
]
await writeFile(
  'dist/licenses.txt',
  (await readFile('public/credits.txt', 'utf8')) +
    (await Promise.all(notices.map(async (name) => `\n${name}\n${await readFile(name, 'utf8')}`))).join(
      '\n',
    ),
)
const mark = await readFile('public/mark.svg')
for (const size of [180, 192, 512]) {
  await sharp(mark, { density: 720 })
    .resize(size)
    .png()
    .toFile(`dist/${size === 180 ? 'apple' : 'icon-' + size}.png`)
}
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#3266fa' } })
  .composite([{ input: await sharp(mark, { density: 720 }).resize(380).png().toBuffer() }])
  .png()
  .toFile('dist/maskable.png')

// A real raster card with a real QR code. It goes through exactly the same pipeline as a photo.
const code = await QRCode.toBuffer('https://northline.example/maya', { width: 330, margin: 3 })
const svg = [
  '<svg width="1500" height="850" xmlns="http://www.w3.org/2000/svg">',
  '<rect width="1500" height="850" fill="white"/><rect width="45" height="850" fill="#295af4"/>',
  '<path d="M135 184L178 105L221 184H193L178 155L162 184Z" fill="#295af4"/>',
  '<g fill="#132140" font-family="DejaVu Sans,sans-serif" font-size="48">',
  '<text x="244" y="165" font-size="52" font-weight="bold">Northline Studio</text>',
  '<text x="135" y="347" font-size="82" font-weight="bold">Maya Chen</text>',
  '<text x="135" y="426" fill="#395abb">Creative Director</text>',
  '<text x="135" y="590">maya@northline.example</text>',
  '<text x="135" y="681">+1 415 555 0126</text></g></svg>',
].join('')
await sharp(Buffer.from(svg))
  .composite([{ input: code, left: 1055, top: 410 }])
  .png()
  .toFile('dist/sample.png')

const options = {
  entryPoints: {
    app: 'src/app.jsx',
    detector: 'src/detector.js',
    reader: 'src/reader.js',
    segment: 'src/segment.js',
    'card-scan': 'src/card-scan.js',
  },
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  external: ['./ort.wasm.min.mjs', './dm-sans.woff2'],
  jsx: 'automatic',
  jsxImportSource: 'preact',
  minify: !serve,
  define: { DEV: String(serve), APP_VERSION: JSON.stringify(release) },
  logLevel: 'info',
}
if (serve) {
  const ctx = await context(options)
  await ctx.watch()
  await ctx.serve({ servedir: 'dist', host: '127.0.0.1', port: 4173 })
} else {
  await build(options)
  const files = (await readdir('dist')).filter((file) => file !== 'sw.js').sort()
  const hash = createHash('sha256')
  for (const file of files) hash.update(file).update(await readFile('dist/' + file))
  const sw = await readFile('src/sw.js', 'utf8')
  const version = hash.update(sw).digest('hex').slice(0, 16)
  const index = await readFile('dist/index.html', 'utf8')
  await writeFile(
    'dist/index.html',
    index.replace('<head>', `<head>\n  <meta name="cardflow-build" content="${version}">`),
  )
  const digests = []
  for (const file of files) {
    digests.push(
      'sha256-' +
        createHash('sha256')
          .update(await readFile('dist/' + file))
          .digest('base64'),
    )
  }
  const config = `const ASSETS = ${JSON.stringify(files)}, VERSION = '${version}', RELEASE = '${release}', DIGESTS = ${JSON.stringify(digests)}\n`
  await writeFile('dist/sw.js', config + sw)
}
