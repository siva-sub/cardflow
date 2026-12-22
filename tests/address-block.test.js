// Fictional tests for logo-fragment companies, multi-column address blocks and
// unit normalisation. No real contact text is used.
import test from 'node:test'
import assert from 'node:assert/strict'
import { extract, normalizeUnits } from '../src/contacts.js'

const L = (text, x, y, w, h, confidence = 0.98) => ({ text, x, y, w, h, confidence })

test('normalizeUnits fixes printed unit formats without touching PO BOX, #01-02, 〒 or ranges', () => {
  assert.equal(normalizeUnits('1 Example Park, 02.01'), '1 Example Park, #02-01')
  assert.equal(normalizeUnits('1 Example Park, a02-01, Example Commons'), '1 Example Park, #02-01, Example Commons')
  assert.equal(normalizeUnits('1 Example Park, 802-01, Example Commons'), '1 Example Park, #02-01, Example Commons')
  assert.equal(normalizeUnits('(Office Suite g03-46/49/33)'), '(Office Suite #03-46/49/33)')
  assert.equal(normalizeUnits('(Office Suite a03-46/49/33)'), '(Office Suite #03-46/49/33)')
  assert.equal(normalizeUnits('(Office Suite #03-46/49/33)'), '(Office Suite #03-46/49/33)')
  assert.equal(normalizeUnits('13 Example Road #01-02 Mezzanine, Example Singapore 048826'), '13 Example Road #01-02 Mezzanine, Example Singapore 048826')
  assert.equal(normalizeUnits('PO BOX 214, Example, QLD 4504, Australia'), 'PO BOX 214, Example, QLD 4504, Australia')
  assert.equal(normalizeUnits('〒100-0005, Chiyoda-ku, Tokyo'), '〒100-0005, Chiyoda-ku, Tokyo')
  assert.equal(normalizeUnits('1-2-32, Example, Showa-ku, Nagoya 466-0064, Japan'), '1-2-32, Example, Showa-ku, Nagoya 466-0064, Japan')
  assert.equal(normalizeUnits('403 Example Tower, 1-2-30, Example, Osaka 552-0007, Japan'), '403 Example Tower, 1-2-30, Example, Osaka 552-0007, Japan')
})

test('logo company is replaced by a clean organisation line in the address block; block joins across interleaved contact columns', () => {
  const lines = [
    L('>VEGA', 46, 46, 252, 43, 0.737),
    L('Mira Hansen', 39, 159, 372, 24, 0.999),
    L('Junior Product Owner', 40, 193, 188, 17, 0.997),
    L('+65 9000 1234', 306, 263, 164, 25, 0.947),
    L('1 Example Park, 02.01', 40, 263, 201, 18, 0.963),
    L('Example Commons', 40, 286, 163, 16, 0.976),
    L('mira.hansen@example.org', 306, 303, 272, 23, 0.989),
    L('VEGA Innovation Hub', 40, 308, 150, 16, 0.992),
    L('(Office Suite g03-46/49/33)', 36, 329, 231, 21, 0.959),
    L('www.vega.org', 306, 342, 131, 25, 0.908),
    L('Singapore 000212', 38, 353, 151, 18, 0.986),
  ]
  const f = extract(lines, [])
  assert.equal(f.name, 'Mira Hansen')
  assert.equal(f.title, 'Junior Product Owner')
  assert.equal(f.company, 'VEGA Innovation Hub')
  assert.equal(f.address, '1 Example Park, #02-01, Example Commons, VEGA Innovation Hub, (Office Suite #03-46/49/33), Singapore 000212')
  assert.equal(f.notes, '')
})

test('garbled logo word does not beat a clean acronym organisation line', () => {
  const lines = [
    L('ZEDXnovation', 46, 46, 220, 40, 0.72),
    L('Mira Hansen', 39, 159, 372, 24, 0.999),
    L('Junior Product Owner', 40, 193, 188, 17, 0.997),
    L('1 Example Park, 02.01', 40, 263, 201, 18, 0.963),
    L('VEGA Innovation Hub', 40, 308, 150, 16, 0.992),
    L('Singapore 000212', 38, 353, 151, 18, 0.986),
  ]
  const f = extract(lines, [])
  assert.equal(f.company, 'VEGA Innovation Hub')
  assert.equal(f.address, '1 Example Park, #02-01, VEGA Innovation Hub, Singapore 000212')
})

test('symbol-prefixed real company names stay usable; logo-only cards do not invent a company', () => {
  const quest = extract([L('→Quest', 40, 60, 160, 24), L('Alex Lee', 40, 120, 200, 24), L('Engineer', 40, 150, 120, 16)], [])
  assert.equal(quest.company, '→Quest')
  const logoOnly = extract([L('>VEGA', 40, 60, 160, 24), L('Alex Lee', 40, 120, 200, 24), L('Engineer', 40, 150, 120, 16)], [])
  assert.equal(logoOnly.company, '')
})

test('short CJK names and companies are never treated as logo fragments', () => {
  const han = extract(
    [L('林一', 40, 40, 80, 24), L('产品经理', 40, 70, 100, 16), L('示例科技', 40, 100, 120, 20), L('lin@example.com', 40, 130, 180, 16)],
    [],
  )
  assert.equal(han.name, '林一')
  assert.equal(han.company, '示例科技')
  assert.equal(han.title, '产品经理')
  const hangul = extract(
    [L('민수', 40, 40, 80, 24), L('한빛전자', 40, 70, 120, 20), L('min@example.com', 40, 100, 180, 16)],
    [],
  )
  assert.equal(hangul.name, '민수')
})

test('existing PO BOX / #01-02 / 〒 address shapes survive extraction unchanged', () => {
  const po = extract([L('Alex Lee', 40, 40, 200, 24), L('Engineer', 40, 70, 120, 16), L('PO BOX 214', 40, 100, 120, 18), L('Example', 40, 125, 100, 18), L('QLD 4504', 40, 150, 100, 18), L('Australia', 40, 175, 100, 18)], [])
  assert.equal(po.address, 'PO BOX 214, Example, QLD 4504, Australia')
  const unit = extract([L('Alex Lee', 40, 40, 200, 24), L('Engineer', 40, 70, 120, 16), L('13 Example Road #01-02 Mezzanine', 40, 100, 260, 18), L('Example Singapore 048826', 40, 125, 220, 18)], [])
  assert.equal(unit.address, '13 Example Road #01-02 Mezzanine, Example Singapore 048826')
  const jp = extract([L('Alex Lee', 40, 40, 200, 24), L('Engineer', 40, 70, 120, 16), L('〒100-0005', 40, 100, 100, 18), L('Chiyoda-ku, Tokyo', 40, 125, 160, 18)], [])
  assert.ok(jp.address.startsWith('〒100-0005'))
})
