import { site } from './site.js'
import sharp from 'sharp'
import assert from 'node:assert/strict'
import { extract } from '../src/contacts.js'

const examples = [
  [
    'zh',
    '王小明',
    '上海星河科技有限公司',
    '销售经理',
    'ming@xinghe.example',
    '+86 138 0013 8000',
    '上海市浦东新区世纪大道88号',
  ],
  [
    'ko',
    '김민수',
    '주식회사 한빛',
    '영업팀장',
    'minsu@hanbit.example',
    '+82 10 1234 5678',
    '서울특별시 강남구 테헤란로 123',
  ],
  ['both', '李华', '한빛전자', '产品经理', 'li@hanbit.example', '+82 10 1234 5678', 'Seoul, Korea'],
  [
    'en',
    'Anna Lee',
    'River Systems',
    'Art Director',
    'anna@river.example',
    '+1 415 555 0127',
    'Boston, MA',
  ],
  [
    'ja',
    '山田 太郎',
    '株式会社未来研究所',
    '営業部長',
    'taro@mirai.example',
    '+81 90 1234 5678',
    '〒100-0001東京都千代田区千代田1-1',
  ],
]
await site(async (page, url) => {
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor()
  await page.context().setOffline(true)
  await page.reload()
  await page.evaluate(() => {
    window.reader = new Worker('./reader.js', { type: 'module' })
  })
  for (const [id, ...fields] of examples) {
    const card = [
      '<svg width="1420" height="820" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#fbfcff"/><rect width="42" height="100%" fill="#294f83"/>',
      ...fields.map(
        (s, i) =>
          `<text x="140" y="${[260, 110, 360, 510, 620, 720][i]}" font-family="DejaVu Sans,WenQuanYi Zen Hei" font-size="${i === 0 ? 102 : i === 1 ? 68 : 52}" fill="#183256">${s}</text>`,
      ),
      '</svg>',
    ].join('')
    const image = await sharp(Buffer.from(card)).jpeg({ quality: 94 }).toBuffer()
    await sharp(image)
      .png()
      .toFile('test-results/lang-' + id + '.png')
    const result = await page.evaluate(
      (encoded) =>
        new Promise((resolve, reject) => {
          window.reader.onmessage = (e) =>
            resolve({ lines: e.data.lines, error: e.data.error, degrees: e.data.degrees })
          window.reader.onerror = reject
          window.reader.postMessage({
            blob: new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))]),
          })
        }),
      image.toString('base64'),
    )
    assert.ok(!result.error)
    const contact = extract(result.lines)
    console.log(id, contact)
    assert.deepEqual(
      [contact.name, contact.company, contact.title, contact.email, contact.phone, contact.address],
      fields.map((s, i) => (i === 4 ? s.replaceAll(' ', '') : s)),
    )
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page
    .locator('input[type=file]')
    .setInputFiles(['test-results/lang-ko.png', 'test-results/lang-zh.png'])
  await page.getByText('王小明', { exact: true }).waitFor({ timeout: 15000 })
  await page.getByText('김민수', { exact: true }).click({ timeout: 15000 })
  await page.getByText('Original OCR text · Korean + Latin').waitFor()
  await page.screenshot({ path: 'test-results/korean-review.png', animations: 'disabled' })
})
