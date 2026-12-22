import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groups, vCards } from '../src/contacts.js'

// Synthetic contacts only: reserved .example domains and 555-01xx numbers.
const US = 'US'
let clock = 0
const card = (id, fields, extra = {}) => ({
  id,
  sid: extra.sid ?? 'session-1',
  time: extra.time ?? ++clock,
  fields: { name: '', email: '', phone: '', company: '', title: '', ...fields },
  qr: extra.qr ?? [],
  ...(extra.identity ? { identity: true } : {}),
  ...(extra.matchExclude ? { matchExclude: extra.matchExclude } : {}),
  ...(extra.edited ? { edited: extra.edited } : {}),
})
const run = (cards, region = US, options) => (options ? groups(cards, region, options) : groups(cards, region))
const groupOf = (list, id) => list.find((g) => g.members.some((m) => m.id === id))
const together = (list, a, b) => {
  const g = groupOf(list, a)
  return Boolean(g && g.members.some((m) => m.id === b))
}
const allTogether = (list, ids) => ids.every((id) => together(list, ids[0], id))
const allApart = (list, ids) => {
  const seen = new Set()
  for (const id of ids) {
    const g = groupOf(list, id)
    assert.ok(g, `missing card ${id}`)
    assert.ok(!seen.has(g), `${id} should not share a group with another listed card`)
    seen.add(g)
  }
}

test('expanded role and shared mailboxes: different names stay apart, the same person joins', () => {
  const cards = [
    card('m1', { name: 'Maya Chen', email: 'hr@acme.example', company: 'Acme' }),
    card('m2', { name: 'Benedict Lee', email: 'hr@acme.example', company: 'Acme' }),
    card('m3', { name: 'M Chen', email: 'hr@acme.example', company: 'Acme' }),
    card('e1', { name: 'Alice Tan', email: 'events@acme.example', company: 'Acme' }),
    card('e2', { name: 'Benedict Lee', email: 'events@acme.example', company: 'Acme' }),
    card('s1', { name: 'Alice Tan', email: 'singapore@acme.example', company: 'Acme' }),
    card('s2', { name: 'Benedict Lee', email: 'singapore@acme.example', company: 'Acme' }),
    card('c1', { name: 'Alice Tan', email: 'careers@acme.example', company: 'Acme' }),
    card('j1', { name: 'Alice Tan', email: 'jobs@acme.example', company: 'Acme' }),
    card('r1', { name: 'Alice Tan', email: 'enquiries@acme.example', company: 'Acme' }),
    card('r2', { name: 'Benedict Lee', email: 'enquiries@acme.example', company: 'Acme' }),
    card('f1', { name: 'Gideon Mercer', email: 'faq@lattice.example\ngideon@mercer.example', company: 'Lattice' }),
    card('f2', { name: 'Bella Mercer', email: 'faq@lattice.example', company: 'Lattice' }),
    card('f3', { name: 'G Mercer', email: 'gideon@mercer.example', company: 'Lattice' }),
    card('v1', { name: 'Nora Vega', email: 'info.vega@orbit.example', company: 'Orbit' }),
    card('v2', { name: 'N Vega', email: 'info.vega@orbit.example', company: 'Orbit' }),
  ]
  const list = run(cards)
  // HR mailbox: Maya + M Chen are one person; Benedict is a colleague.
  assert.equal(together(list, 'm1', 'm3'), true)
  assert.equal(together(list, 'm1', 'm2'), false)
  assert.equal(together(list, 'm3', 'm2'), false)
  assert.equal(together(list, 'm1', 'e1'), false)
  assert.equal(together(list, 'm1', 's1'), false)
  assert.equal(together(list, 'm1', 'c1'), false)
  assert.equal(together(list, 'm1', 'j1'), false)
  assert.equal(together(list, 'm1', 'r1'), false)
  // events / singapore / enquiries: each different-name pair stays apart.
  allApart(list, ['e1', 'e2'])
  allApart(list, ['s1', 's2'])
  allApart(list, ['r1', 'r2'])
  // faq@ is shared; Gideon's personal email still joins his G Mercer rescan.
  assert.equal(together(list, 'f1', 'f3'), true)
  assert.equal(together(list, 'f1', 'f2'), false)
  assert.equal(together(list, 'f3', 'f2'), false)
  // A role-ish word beside a personal name is treated as shared: same person joins.
  assert.equal(together(list, 'v1', 'v2'), true)
  const hr = groupOf(list, 'm1')
  const role = hr.evidence.find((e) => e.kind === 'role-email')
  assert.equal(role.value, 'hr@acme.example')
  assert.equal(role.shared, true)
  assert.deepEqual(role.members, ['m3', 'm1'])
  assert.deepEqual(hr.reasons, ['role-email', 'name-variant'])
})

test('role mailbox shared by two clearly different names never merges them, even with one phone', () => {
  const line = '+1 (212) 555-0140'
  const cards = [
    card('a', { name: 'Alex Lee', email: 'info@role.example', phone: line, company: 'Role Co' }),
    card('b', { name: 'Benedict Lee', email: 'info@role.example', phone: line, company: 'Role Co' }),
    card('c', { name: 'A Lee', email: 'info@role.example', phone: line, company: 'Role Co' }),
    card('d', { name: 'Alex Lee', email: 'info@role.example', phone: line, company: 'Role Co' }),
  ]
  const list = run(cards)
  // A Lee and Alex Lee are compatible names on the same shared mailbox + phone;
  // Benedict is clearly different and stays alone.
  assert.equal(together(list, 'a', 'c'), true)
  assert.equal(together(list, 'a', 'd'), true)
  assert.equal(together(list, 'a', 'b'), false)
  assert.equal(together(list, 'c', 'b'), false)
  assert.equal(together(list, 'd', 'b'), false)
  const a = groupOf(list, 'a')
  assert.equal(a.evidence.filter((e) => e.kind === 'role-email').length, 1)
  assert.equal(a.evidence.find((e) => e.kind === 'role-email').shared, true)
  assert.ok(a.evidence.some((e) => e.kind === 'name' && e.nameVariant === true))
  // The phone is used by clearly different names, so it is flagged shared.
  assert.ok(a.evidence.some((e) => e.kind === 'phone' && e.shared === true))
})

test('non-generic shared mailboxes do not merge clearly different names, compatible names do', () => {
  const cards = [
    card('a', { name: 'Alex Lee', email: 'alex@alias.example', company: 'Alias Co' }),
    card('b', { name: 'A Lee', email: 'alex@alias.example', company: 'Alias Co' }),
    card('c', { name: 'Benedict Lee', email: 'alex@alias.example', company: 'Alias Co' }),
    card('d', { name: 'Maya Chen', email: 'maya@alias.example\nmaya.chen@alias.example', company: 'Alias Co' }),
    card('e', { name: 'Maya Lim', email: 'maya@alias.example', company: 'Alias Co' }),
    card('f', { name: 'Maya Chen', email: 'maya.chen@alias.example', company: 'Alias Co' }),
  ]
  const list = run(cards)
  assert.equal(together(list, 'a', 'b'), true)
  assert.equal(together(list, 'a', 'c'), false)
  assert.equal(together(list, 'b', 'c'), false)
  // Same first name, different surname, same shared mailbox: separate.
  assert.equal(together(list, 'd', 'e'), false)
  // The same person's own personal email still recovers the duplicate.
  assert.equal(together(list, 'd', 'f'), true)
  const g = groupOf(list, 'a')
  const email = g.evidence.find((e) => e.kind === 'email')
  assert.equal(email.value, 'alex@alias.example')
  assert.equal(email.shared, true)
  assert.ok(g.reasons.includes('shared-email'))
  assert.deepEqual(g.evidence.find((e) => e.kind === 'name').members.sort(), ['a', 'b'])
})

test('shared office phones never join different names; duplicates and same-name colleagues stay conservative', () => {
  const line = '+1 (212) 555-0150'
  const cards = [
    // Four different people share the office line.
    card('h1', { name: 'Tobias Renner', email: 'hyeonsik@northwind.example', phone: `+1 (415) 555-0151\n${line}`, company: 'Northwind' }),
    card('h2', { name: 'Tobias Renner', email: 'hyeonsik@northwind.example', phone: line, company: 'Northwind', time: 50 }),
    card('h3', { name: 'Tobias Renner', email: '', phone: line, company: 'Northwind', time: 51 }),
    card('s1', { name: 'Elias Hartmann', email: 'seoyong@northwind.example', phone: line, company: 'Northwind' }),
    card('s2', { name: 'Elias Hartmann', email: 'seoyong@northwind.example', phone: line, company: 'Northwind' }),
    // Same-name colleagues: distinct personal emails, different titles, shared line.
    card('c1', { name: 'Alex Lee', email: 'alex.lee.one@northwind.example', phone: line, company: 'Northwind', title: 'Sales Manager' }),
    card('c2', { name: 'Alex Lee', email: 'alex.lee.two@northwind.example', phone: line, company: 'Northwind', title: 'Software Engineer' }),
    // Same-name colleagues with different role mailboxes, no personal email.
    card('r1', { name: 'Alex Lee', email: 'info@northwind.example', phone: line, company: 'Northwind', title: 'Procurement Lead' }),
    card('r2', { name: 'Alex Lee', email: 'sales@northwind.example', phone: line, company: 'Northwind', title: 'Account Executive' }),
    // Same-name colleagues on a line used by nobody else, no emails, different titles.
    card('t1', { name: 'Priya Iyer', email: '', phone: '+1 (212) 555-0161', company: 'Northwind', title: 'Product Manager' }),
    card('t2', { name: 'Priya Iyer', email: '', phone: '+1 (212) 555-0161', company: 'Northwind', title: 'Security Engineer' }),
    // Two other same-name colleagues with distinct personal emails on their own line;
    // each person's duplicates still join their own email.
    card('t3', { name: 'Priya Iyer', email: 'priya.one@northwind.example', phone: '+1 (212) 555-0160', company: 'Northwind', title: 'Product Manager' }),
    card('t4', { name: 'Priya Iyer', email: 'priya.one@northwind.example', phone: '+1 (212) 555-0160', company: 'Northwind', title: 'Product Manager' }),
    card('t5', { name: 'Priya Iyer', email: 'priya.two@northwind.example', phone: '+1 (212) 555-0160', company: 'Northwind', title: 'Security Engineer' }),
    card('t6', { name: 'Priya Iyer', email: 'priya.two@northwind.example', phone: '+1 (212) 555-0160', company: 'Northwind', title: 'Security Engineer' }),
  ]
  const list = run(cards)
  // Tobias's three scans join through the personal email; the line stays shared.
  assert.equal(allTogether(list, ['h1', 'h2', 'h3']), true)
  // Elias's two scans join by name + line (one personal email anchors them).
  assert.equal(allTogether(list, ['s1', 's2']), true)
  // Different people on the shared line never join.
  assert.equal(together(list, 'h1', 's1'), false)
  assert.equal(together(list, 'h1', 'c1'), false)
  assert.equal(together(list, 'h1', 'c2'), false)
  assert.equal(together(list, 's1', 'c1'), false)
  // Same-name colleagues stay apart.
  assert.equal(together(list, 'c1', 'c2'), false)
  assert.equal(together(list, 'r1', 'r2'), false)
  assert.equal(together(list, 'c1', 'r1'), false)
  assert.equal(together(list, 'c2', 'r2'), false)
  assert.equal(together(list, 't1', 't2'), false)
  // Each Priya's duplicates join only their own email.
  assert.equal(allTogether(list, ['t3', 't4']), true)
  assert.equal(allTogether(list, ['t5', 't6']), true)
  assert.equal(together(list, 't3', 't5'), false)
  assert.equal(together(list, 't3', 't1'), false)
  const h = groupOf(list, 'h1')
  const phone = h.evidence.find((e) => e.kind === 'phone')
  assert.equal(phone.value, '+12125550150')
  assert.equal(phone.shared, true)
  assert.ok(h.reasons.includes('shared-phone'))
  // The same-name colleagues never appear in one group's evidence together.
  for (const id of ['c1', 'c2', 'r1', 'r2', 't1', 't2']) {
    const g = groupOf(list, id)
    for (const m of g.evidence.flatMap((e) => e.members)) {
      if (id === 'c1') assert.notEqual(m, 'c2')
      if (id === 'r1') assert.notEqual(m, 'r2')
      if (id === 't1') assert.notEqual(m, 't2')
    }
  }
})

test('existing shared-mailbox + phone case keeps its groups and adds explainable evidence', () => {
  const cards = [
    card('c0', { name: 'Alex Lee', email: 'INFO@company.example', phone: '415-555-0126' }, { time: 0 }),
    card('c1', { name: 'Alex Lee', email: 'alex@company.example', phone: '+1 (415) 555 0126' }, { time: 1 }),
    card('c2', { name: 'Benedict Lee', email: 'info@company.example', phone: '+14155550126' }, { time: 2 }),
    card('c3', { name: 'A Lee', email: 'Alex@Company.example', phone: '' }, { time: 3 }),
  ]
  const list = run(cards, US)
  assert.equal(list.length, 2)
  assert.equal(list[0].members.length, 3)
  assert.equal(together(list, 'c0', 'c1'), true)
  assert.equal(together(list, 'c1', 'c3'), true)
  assert.equal(together(list, 'c0', 'c2'), false)
  // Without a default region the local-format number does not match the
  // international ones, so the same cards form three groups (existing contract).
  assert.equal(groups(cards).length, 3)
  const g = groupOf(list, 'c0')
  assert.deepEqual(g.members.map((m) => m.id), ['c3', 'c1', 'c0'])
  assert.deepEqual(
    g.evidence.map((e) => e.kind),
    ['email', 'phone', 'name'],
  )
  assert.equal(g.evidence[0].value, 'alex@company.example')
  assert.equal(g.evidence[0].shared, false)
  assert.deepEqual(g.evidence[0].members, ['c3', 'c1'])
  assert.equal(g.evidence[1].value, '+14155550126')
  assert.equal(g.evidence[1].shared, true)
  assert.deepEqual(g.evidence[1].members, ['c1', 'c0'])
  assert.equal(g.evidence[2].nameVariant, true)
  assert.deepEqual(g.evidence[2].members, ['c1', 'c3'])
  assert.deepEqual(g.reasons, ['email', 'phone', 'shared-phone', 'name-variant'])
  assert.deepEqual(groupOf(list, 'c2').evidence, [])
  assert.deepEqual(groupOf(list, 'c2').reasons, [])
})

test('name variants recover same-person splits: OCR, initials, CJK spacing/trad-simp and mixed script', () => {
  // OCR truncation and one dropped/added letter on a shared private mobile.
  const ocr = run([
    card('j1', { name: 'DEREK HOLLOWAY', phone: '+1 (415) 555-0171', company: 'Zero' }),
    card('j2', { name: 'DEREK HOLLOWA', phone: '+1 (415) 555-0171', company: 'Zero' }),
    card('j3', { name: 'DEREK HOLLOWY', phone: '+1 (415) 555-0171', company: 'Zero' }),
  ])
  assert.equal(ocr.length, 1)
  assert.deepEqual(ocr[0].members.map((m) => m.id).sort(), ['j1', 'j2', 'j3'])
  assert.ok(ocr[0].evidence.filter((e) => e.kind === 'name').every((e) => e.nameVariant === true))
  assert.ok(ocr[0].evidence.some((e) => e.kind === 'name' && e.value === 'DEREK HOLLOWAY / DEREK HOLLOWA'))
  // Initials and token forms of the same private mobile.
  const initials = run([
    card('a1', { name: 'Alex Lee', phone: '+1 (415) 555-0172' }),
    card('a2', { name: 'A Lee', phone: '+1 (415) 555-0172' }),
    card('a3', { name: 'Alex L', phone: '+1 (415) 555-0172' }),
  ])
  assert.equal(initials.length, 1)
  assert.equal(allTogether(initials, ['a1', 'a2', 'a3']), true)
  // CJK spacing, and traditional/simplified spelling of the same name.
  const cjk = run([
    card('c1', { name: '山田 太郎', email: 'taro.yamada@sumi.example', phone: '+1 (415) 555-0173' }),
    card('c2', { name: '山田太郎', email: 'taro.yamada@sumi.example', phone: '+1 (415) 555-0173' }),
    card('c3', { name: '李偉明', email: 'weiming.li@sumi.example', phone: '+1 (415) 555-0174' }),
    card('c4', { name: '李伟明', email: 'weiming.li@sumi.example', phone: '+1 (415) 555-0174' }),
  ])
  assert.equal(together(cjk, 'c1', 'c2'), true)
  assert.equal(together(cjk, 'c3', 'c4'), true)
  assert.equal(together(cjk, 'c1', 'c3'), false)
  // Mixed-script card variants across a shared personal email.
  const mixed = run([
    card('k1', { name: 'Jisoo Park 박지수', email: 'jisoo.park@sumi.example' }),
    card('k2', { name: '박지수', email: 'jisoo.park@sumi.example' }),
    card('k3', { name: 'Jisoo Park', email: 'jisoo.park@sumi.example' }),
  ])
  assert.equal(mixed.length, 1)
  assert.equal(allTogether(mixed, ['k1', 'k2', 'k3']), true)
  // A card's own email localpart spells the other card's romanised name.
  const alias = run([
    card('x1', { name: '高橋 みさき', email: 'misaki.takahashi@sumi.example', phone: '+1 (415) 555-0175' }),
    card('x2', { name: 'Misaki Takahashi', email: 'misaki@personal.example', phone: '+1 (415) 555-0175' }),
    card('y1', { name: '林晓彤', email: 'xiaotong.lin@sumi.example' }),
    card('y2', { name: 'Xiaotong Lin', email: 'xiaotong.lin@sumi.example' }),
    card('y3', { name: 'Lin Xiaotong 林晓彤', email: 'xiaotong.lin@sumi.example' }),
  ])
  assert.equal(together(alias, 'x1', 'x2'), true)
  assert.equal(allTogether(alias, ['y1', 'y2', 'y3']), true)
  assert.equal(alias.find((g) => g.members.some((m) => m.id === 'x1')).evidence.some((e) => e.kind === 'name' && e.nameVariant), true)
})

test('initial-only bridges cannot pull clearly different full names together through a chain', () => {
  const line = '+1 (212) 555-0180'
  const cards = [
    card('a', { name: 'A Lee', email: 'alex@trans.example', phone: line, company: 'Trans Co' }),
    card('b', { name: 'Alex Lee', email: 'alex@trans.example', phone: line, company: 'Trans Co' }),
    card('c', { name: 'Alice Lee', email: 'alice@trans.example', phone: line, company: 'Trans Co' }),
    card('d', { name: 'Benedict Lee', email: 'benedict@trans.example', phone: line, company: 'Trans Co' }),
  ]
  const list = run(cards)
  // A Lee + Alex Lee merge by the private email; Alice and Benedict stay apart.
  assert.equal(together(list, 'a', 'b'), true)
  assert.equal(together(list, 'a', 'c'), false)
  assert.equal(together(list, 'b', 'c'), false)
  assert.equal(together(list, 'a', 'd'), false)
  assert.equal(together(list, 'c', 'd'), false)
  // The phone line is shared across clearly different names.
  assert.equal(groupOf(list, 'a').evidence.find((e) => e.kind === 'phone').shared, true)
  // A shared mailbox with a personal alias cannot join incompatible names either.
  const mail = run([
    card('m1', { name: 'Alex Lee', email: 'front.office@trans.example', phone: '+1 (415) 555-0181' }),
    card('m2', { name: 'A Lee', email: 'front.office@trans.example', phone: '+1 (415) 555-0181' }),
    card('m3', { name: 'Benedict Lee', email: 'front.office@trans.example', phone: '+1 (415) 555-0181' }),
  ])
  assert.equal(together(mail, 'm1', 'm2'), true)
  assert.equal(together(mail, 'm1', 'm3'), false)
  assert.equal(together(mail, 'm2', 'm3'), false)
})

test('different CJK and cross-script names sharing a line or role mailbox stay apart', () => {
  const line = '+1 (212) 555-0190'
  const cards = [
    card('c1', { name: '李偉明', email: 'weiming.li@sumi.example', phone: line }),
    card('c2', { name: '李伟明', email: 'weiming.li@sumi.example', phone: line }),
    card('c3', { name: '李偉強', email: 'weiqiang.li@sumi.example', phone: line }),
    card('c4', { name: '山田太郎', email: 'yt@sumi.example', phone: line }),
    card('c5', { name: 'Taro Yamada', email: 'ty@personal.example', phone: line }),
    card('r1', { name: '山田太郎', email: 'info@sumi.example' }),
    card('r2', { name: '佐藤花子', email: 'info@sumi.example' }),
  ]
  const list = run(cards)
  assert.equal(together(list, 'c1', 'c2'), true)
  assert.equal(together(list, 'c1', 'c3'), false)
  assert.equal(together(list, 'c1', 'c4'), false)
  assert.equal(together(list, 'c4', 'c5'), false)
  assert.equal(together(list, 'c3', 'c4'), false)
  assert.equal(together(list, 'r1', 'r2'), false)
  assert.equal(together(list, 'c4', 'r1'), false)
})

test('missing fields: personal email or a private phone attaches a nameless rescan, shared lines do not', () => {
  const privatePhone = '+1 (415) 555-0191'
  const line = '+1 (212) 555-0192'
  const cards = [
    // Name + email + private phone; rescan lost the name; another lost phone and email.
    card('v1', { name: 'Victor Rossi', email: 'victor.rossi@harbor.example', phone: privatePhone, company: 'Harbor' }),
    card('v2', { name: '', email: 'victor.rossi@harbor.example', phone: privatePhone, company: 'Harbor' }),
    card('v3', { name: 'Victor Rossi', email: '', phone: privatePhone, company: 'Harbor' }),
    card('v4', { name: 'V Rossi', email: 'victor.rossi@harbor.example', phone: '', company: 'Harbor' }),
    // Only a private mobile on a nameless rescan: joins the single named cluster.
    card('n1', { name: 'Nadia Khan', email: 'nadia.khan@harbor.example', phone: '+1 (415) 555-0193', company: 'Harbor' }),
    card('n2', { name: '', email: '', phone: '+1 (415) 555-0193', company: '' }),
    // Shared office line: a nameless scan cannot pick a person.
    card('e1', { name: 'Elena Rossi', email: 'elena.rossi@harbor.example', phone: line, company: 'Harbor' }),
    card('e2', { name: 'Hugo Bauer', email: 'hugo.bauer@harbor.example', phone: line, company: 'Harbor' }),
    card('e3', { name: '', email: '', phone: line, company: 'Harbor' }),
    // A nameless card with the personal email still joins Elena.
    card('e4', { name: '', email: 'elena.rossi@harbor.example', phone: line, company: 'Harbor' }),
    // An initial-form rescan with no email follows Elena's personal email on the line.
    card('e5', { name: 'E Rossi', email: '', phone: line, company: 'Harbor' }),
    // Role mailbox + missing name cannot identify a person.
    card('r1', { name: 'Maya Chen', email: 'info@harbor.example' }),
    card('r2', { name: '', email: 'info@harbor.example' }),
  ]
  const list = run(cards)
  assert.equal(allTogether(list, ['v1', 'v2', 'v3', 'v4']), true)
  assert.equal(allTogether(list, ['n1', 'n2']), true)
  assert.equal(together(list, 'e1', 'e2'), false)
  assert.equal(together(list, 'e3', 'e1'), false)
  assert.equal(together(list, 'e3', 'e2'), false)
  assert.equal(allTogether(list, ['e1', 'e4', 'e5']), true)
  assert.equal(together(list, 'e5', 'e2'), false)
  assert.equal(together(list, 'r1', 'r2'), false)
})

test('QR-only matching consolidates the same profile, allows OCR name variants, and keeps profiles/IDs apart', () => {
  const one = 'https://profiles.example/one'
  const two = 'https://profiles.example/two'
  const cards = [
    card('q1', { name: 'Alex Lee', website: one }, { qr: [one] }),
    card('q2', { name: 'A Lee', website: one }, { qr: [one] }),
    card('q3', { name: 'Alex Lee', website: 'https://profiles.example/team' }, { qr: ['https://profiles.example/team'] }),
    card('q4', { name: 'Benedict Lee', website: 'https://profiles.example/team' }, { qr: ['https://profiles.example/team'] }),
    card('q5', { name: '', website: one }, { qr: [one] }),
    card('q6', { name: '', website: two }, { qr: [two] }),
    card('q7', { name: '', website: two }, { qr: [two] }),
    card('i1', { name: 'ID Person One' }, { qr: ['ID:private-1'], identity: true }),
    card('i2', { name: 'ID Person Two' }, { qr: ['ID:private-1'], identity: true }),
  ]
  const list = run(cards)
  // q1/q2 merge via QR + compatible names; the nameless q5 joins that single cluster.
  assert.equal(allTogether(list, ['q1', 'q2', 'q5']), true)
  // Different names on the same company profile QR stay apart.
  assert.equal(together(list, 'q3', 'q4'), false)
  // Different QR payloads stay apart; duplicate nameless scans of one payload merge.
  assert.equal(allTogether(list, ['q6', 'q7']), true)
  assert.equal(together(list, 'q6', 'q5'), false)
  assert.equal(together(list, 'q1', 'q3'), false)
  // Identity payloads never group and are removed from group.qr.
  assert.equal(together(list, 'i1', 'i2'), false)
  assert.deepEqual(groupOf(list, 'i1').qr, [])
  const g = groupOf(list, 'q1')
  assert.deepEqual(g.evidence.find((e) => e.kind === 'qr').value, one)
  assert.equal(g.evidence.find((e) => e.kind === 'qr').shared, false)
  assert.ok(g.evidence.some((e) => e.kind === 'name' && e.nameVariant === true))
  assert.deepEqual(g.reasons, ['qr', 'name-variant'])
})

test('matchExclude is symmetric, wins over every key and survives transitive chains', () => {
  // Symmetric: writing the exclusion on either card is enough.
  const pair = [
    card('a1', { name: 'Alex Lee', email: 'alex@excl.example', phone: '+1 (415) 555-0201' }),
    card('b1', { name: 'Alex Lee', email: 'alex@excl.example', phone: '+1 (415) 555-0201' }),
  ]
  const onB = run([{ ...pair[0] }, { ...pair[1], matchExclude: ['a1'] }])
  assert.equal(onB.length, 2)
  assert.equal(together(onB, 'a1', 'b1'), false)
  const onA = run([{ ...pair[0], matchExclude: ['b1'] }, { ...pair[1] }])
  assert.equal(onA.length, 2)
  // Empty/missing matchExclude behaves exactly as before.
  assert.equal(run([{ ...pair[0], matchExclude: [] }, { ...pair[1] }]).length, 1)
  // Hard across email + phone + a third bridging card: a and b never share a group.
  const chain = [
    card('a', { name: 'Alex Lee', email: 'team@excl.example', phone: '+1 (415) 555-0202' }, { matchExclude: ['b'] }),
    card('b', { name: 'Alex Lee', email: 'team@excl.example', phone: '+1 (415) 555-0202' }),
    card('c', { name: 'Alex Lee', email: 'team@excl.example', phone: '+1 (415) 555-0202' }),
  ]
  const split = run(chain)
  assert.equal(together(split, 'a', 'b'), false)
  assert.equal(together(split, 'a', 'c') && together(split, 'b', 'c'), false)
  assert.equal(split.length, 2)
  assert.ok(['a', 'b'].every((id) => groupOf(split, id)))
  // Evidence in a split group never names the excluded card.
  for (const g of split) {
    const ids = new Set(g.members.map((m) => m.id))
    for (const ev of g.evidence) {
      if (ev.kind === 'name') for (const id of ev.members) assert.ok(ids.has(id))
      if (ev.kind !== 'name') for (const id of ev.members) assert.ok(ids.has(id))
    }
  }
  // The excluded card can still merge with someone outside the excluded set.
  const outside = run([
    card('x', { name: 'Alex Lee', email: 'alex@outside.example' }, { matchExclude: ['y'] }),
    card('y', { name: 'Alex Lee', email: 'alex@outside.example', phone: '+1 (415) 555-0203' }),
    card('z', { name: 'Alex Lee', email: '', phone: '+1 (415) 555-0203' }),
  ])
  assert.equal(together(outside, 'x', 'y'), false)
  assert.equal(together(outside, 'y', 'z'), true)
  // options.exclude is symmetric and works for callers that do not store the field.
  const opts = [card('o1', { name: 'Maya Chen', email: 'maya@excl.example' }), card('o2', { name: 'Maya Chen', email: 'maya@excl.example' })]
  assert.equal(run(opts, US, { exclude: [['o1', 'o2']] }).length, 2)
  assert.equal(run(opts, US, { exclude: [['o2', 'o1']] }).length, 2)
  assert.equal(run(opts, US, { exclude: [] }).length, 1)
})

test('evidence is backward compatible: anchor order, fields, QR, exports and no leaked match fields', () => {
  const cards = [
    card('old', { name: 'Alex Lee', email: 'alex@anchor.example', notes: 'first' }, { time: 10, edited: 5 }),
    card('new', { name: 'Alex Lee', email: 'alex@anchor.example', notes: 'second' }, { time: 20 }),
    card('edit', { name: 'Alex Lee', email: 'alex@anchor.example', notes: 'third' }, { time: 30, edited: 40 }),
  ]
  const list = run(cards)
  assert.equal(list.length, 1)
  const g = list[0]
  // members[0] is the newest edited/time; splitting preserves that rule.
  assert.equal(g.members[0].id, 'edit')
  assert.deepEqual(new Set(g.members.map((m) => m.id)), new Set(['old', 'new', 'edit']))
  assert.equal(g.fields.email, 'alex@anchor.example')
  assert.ok(g.fields.notes.includes('first') && g.fields.notes.includes('second') && g.fields.notes.includes('third'))
  assert.deepEqual(g.evidence.map((e) => e.kind), ['email'])
  assert.deepEqual(g.reasons, ['email'])
  assert.ok(!('matchExclude' in g) && !('evidence' in g.fields))
  // Extra fields do not disturb exports or contact rows.
  const vcf = vCards(list)
  assert.match(vcf, /FN:Alex Lee/)
  assert.doesNotMatch(vcf, /Matched by|evidence/)
  // Splitting a group keeps the remaining member ordering by edited/time.
  const split = run([
    { ...cards[0] },
    { ...cards[1], matchExclude: ['edit'] },
    cards[2],
  ])
  assert.equal(together(split, 'old', 'new'), true)
  assert.equal(together(split, 'old', 'edit'), false)
  assert.equal(groupOf(split, 'edit').members[0].id, 'edit')
  // A nameless singleton still returns every legacy field plus empty evidence.
  const single = run([card('solo', { name: 'Solo Person' })])
  assert.deepEqual(Object.keys(single[0]).sort(), ['evidence', 'fields', 'members', 'qr', 'reasons'])
  assert.deepEqual(single[0].evidence, [])
  assert.deepEqual(single[0].reasons, [])
})

test('1000+ cards stay fast, with shared mailboxes, office lines, colleagues and QR-only records', () => {
  const FIRST = [
    'Alex', 'Benedict', 'Alice', 'Jonas', 'Andrew', 'Maya', 'Samira', 'Priya', 'Daniel', 'Karen',
    'Taro', 'Hanako', 'Nadia', 'Omar', 'Elena', 'Victor', 'Sofia', 'Harper', 'Quinn', 'Rowan',
    'Sienna', 'Marcus', 'Leila', 'Hugo', 'Iris', 'Theo', 'Nora', 'Gabriel', 'Amara', 'Felix',
    'Yuki', 'Sora', 'Ravi', 'Mei', 'Jun', 'Aisha', 'Diego', 'Lena', 'Ben', 'Ivy',
    'Owen', 'Zoe', 'Leo', 'Mia', 'Eli', 'Ada', 'Max', 'Lily', 'Ryan', 'Chloe',
  ]
  const LAST = [
    'Lee', 'Tan', 'Lim', 'Ng', 'Anders', 'Lopez', 'Souza', 'Chen', 'Wong', 'Yamada',
    'Sato', 'Kim', 'Park', 'Choi', 'Silva', 'Khan', 'Rossi', 'Novak', 'Haddad', 'Okafor',
    'Bauer', 'Fischer', 'Moreau', 'Costa', 'Iyer', 'Nakamura', 'Kobayashi', 'Larsen', 'Vega', 'Reed',
    'Stone', 'Hart', 'Wells', 'Cole', 'Boyd', 'Ford', 'Gray', 'Hunt', 'Long', 'Price',
    'Shaw', 'Snow', 'West', 'York', 'Zane', 'Dunn', 'Fox', 'Hale', 'Kerr', 'Moss',
  ]
  const nameFor = (n) => `${FIRST[n % FIRST.length]} ${LAST[Math.floor(n / FIRST.length) % LAST.length]}`
  const us = (n) => `+1 (415) 555-${1000 + n}`
  const line = (n) => `+1 (212) 555-${1000 + n}`
  const cards = []
  const expected = [] // arrays of card ids that must each be one group
  let n = 0
  let time = 0
  // 250 people x 3 scans: rescan, initial variant, nameless rescan (all share email).
  for (let p = 0; p < 250; p++, n++) {
    const name = nameFor(n)
    const email = `person${p}@scale.example`
    const ids = [`p${p}a`, `p${p}b`, `p${p}c`]
    const first = name.split(' ')[0]
    const last = name.split(' ')[1]
    cards.push(
      { id: ids[0], time: time++, fields: { name, email, phone: us(p) }, qr: [] },
      { id: ids[1], time: time++, fields: { name: `${first[0]} ${last}`, email, phone: us(p) }, qr: [] },
      { id: ids[2], time: time++, fields: { name: '', email, phone: us(p) }, qr: [] },
    )
    expected.push(ids)
  }
  // 320 people on one shared events mailbox, one scan each: all separate.
  for (let p = 0; p < 320; p++, n++) {
    const id = `r${p}`
    cards.push({ id, time: time++, fields: { name: nameFor(n), email: 'events@scale.example', company: 'Expo' }, qr: [] })
    expected.push([id])
  }
  // 20 same-name colleague pairs: same name, line and company; distinct emails and titles.
  for (let p = 0; p < 20; p++, n++) {
    const name = nameFor(n)
    for (let k = 0; k < 2; k++) {
      const id = `c${p}${k}`
      cards.push({
        id,
        time: time++,
        fields: { name, email: `colleague${p}.${k}@scale.example`, phone: line(p), company: 'Scale Co', title: k ? 'Engineer' : 'Manager' },
        qr: [],
      })
      expected.push([id])
    }
  }
  // 25 QR-only people, two scans each, with an OCR name variant.
  for (let p = 0; p < 25; p++, n++) {
    const name = nameFor(n)
    const url = `https://profiles.example/scale-${p}`
    const ids = [`q${p}a`, `q${p}b`]
    cards.push(
      { id: ids[0], time: time++, fields: { name, website: url }, qr: [url] },
      { id: ids[1], time: time++, fields: { name: `${name.split(' ')[0][0]} ${name.split(' ')[1]}`, website: url }, qr: [url] },
    )
    expected.push(ids)
  }
  assert.equal(cards.length, 1160)
  const timings = []
  let list
  for (let r = 0; r < 3; r++) {
    const start = process.hrtime.bigint()
    list = groups(cards, US)
    timings.push(Number(process.hrtime.bigint() - start) / 1e6)
  }
  timings.sort((a, b) => a - b)
  assert.equal(list.length, expected.length)
  assert.equal(
    list.reduce((sum, g) => sum + g.members.length, 0),
    cards.length,
  )
  const groupIndex = new Map()
  list.forEach((g, i) => g.members.forEach((m) => groupIndex.set(m.id, i)))
  for (const ids of expected) {
    assert.equal(new Set(ids.map((id) => groupIndex.get(id))).size, 1, `split ${ids.join(',')}`)
  }
  // Shared events mailbox block must not merge different names.
  assert.ok(!list.some((g) => g.members.length > 5))
  assert.ok(timings[Math.floor(timings.length / 2)] < 1500, `median ${timings[1]}ms`)
})
