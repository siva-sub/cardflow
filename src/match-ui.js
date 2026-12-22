// Copy and chip text for Matching scans evidence. Pure so it can be unit
// tested without a browser. Evidence shape from groups():
//   { kind: 'email'|'role-email'|'phone'|'qr'|'name', value?, members: [cardId], shared?, nameVariant? }
// Older callers may only provide `reasons` (['email', ...]) or nothing; those
// fall back to the same vocabulary so the dialog stays usable.
const VARIANTS = {
  email: 'email',
  'email-shared': 'email-shared',
  'role-email': 'role-email',
  phone: 'phone',
  'phone-shared': 'phone-shared',
  qr: 'qr',
  name: 'name',
}
const LEGACY = {
  email: 'email',
  'shared-email': 'email-shared',
  'role-email': 'role-email',
  phone: 'phone',
  'shared-phone': 'phone-shared',
  qr: 'qr',
  'name-variant': 'name',
  name: 'name',
}
// Wording follows the semantics the matcher reports: personal email/phone/QR
// are identity evidence; shared mailboxes, shared office lines and name
// variants are marked for review.
const COPY = {
  email: {
    group: 'Matched by personal email',
    member: 'Same email',
    weak: false,
  },
  'email-shared': {
    group: 'Matched by shared email (review)',
    member: 'Shared email (review)',
    weak: true,
  },
  'role-email': {
    group: 'Same name + shared mailbox (review)',
    member: 'Shared mailbox (review)',
    weak: true,
  },
  phone: {
    group: 'Matched by phone',
    member: 'Same phone',
    weak: false,
  },
  'phone-shared': {
    group: 'Matched by phone (shared office line, review)',
    member: 'Shared office line (review)',
    weak: true,
  },
  qr: {
    group: 'Matched by QR',
    member: 'Same QR',
    weak: false,
  },
  name: {
    group: 'Likely same name (variant/OCR)',
    member: 'Similar name (review)',
    weak: true,
  },
}

function variantFor(item) {
  if (!item || typeof item !== 'object') return null
  switch (item.kind) {
    case 'email':
    case 'shared-email':
      return item.kind === 'shared-email' || item.shared ? 'email-shared' : 'email'
    case 'role-email':
      return 'role-email'
    case 'phone':
    case 'shared-phone':
      return item.kind === 'shared-phone' || item.shared ? 'phone-shared' : 'phone'
    case 'qr':
      return item.shared ? null : 'qr'
    case 'name':
    case 'name-variant':
    case 'similar-name':
      // Any name link the matcher reports is a non-exact variant.
      return 'name'
    default:
      return VARIANTS[item.kind] || null
  }
}

function labelFor(item) {
  const variant = variantFor(item)
  if (!variant) return null
  return {
    variant,
    value: typeof item.value === 'string' ? item.value.trim() : '',
  }
}

// Collapse repeated evidence (same variant) into one chip, joining distinct
// values for the tooltip.
function dedupe(labels) {
  const seen = new Map()
  for (const label of labels) {
    const found = seen.get(label.variant)
    if (!found) {
      seen.set(label.variant, { ...label, values: label.value ? [label.value] : [] })
      continue
    }
    if (label.value && !found.values.includes(label.value)) found.values.push(label.value)
  }
  return [...seen.values()].map(({ values, ...label }) => ({
    ...label,
    title: values.slice(0, 3).join(' · ').slice(0, 160),
  }))
}

export function evidenceLabels(evidence = [], reasons = []) {
  const items = []
  if (Array.isArray(evidence) && evidence.length) {
    for (const entry of evidence) {
      const label = labelFor(entry)
      if (label) items.push(label)
    }
  } else if (Array.isArray(reasons)) {
    for (const reason of reasons) {
      const variant = LEGACY[reason]
      if (variant) items.push({ variant, value: '' })
    }
  }
  return dedupe(items)
}

// Chips for the group header, for example "Matched by personal email",
// "Matched by phone", "Matched by QR" or a review label for shared evidence.
export function groupReasonChips(evidence, reasons) {
  return evidenceLabels(evidence, reasons).map((label) => ({
    text: COPY[label.variant].group,
    weak: COPY[label.variant].weak,
    title: label.title,
  }))
}

// Chips shown under a non-anchor member: which evidence links this scan to the
// rest of the group, for example "Same email", "Same phone" or "Same QR".
export function memberReasonChips(evidence, memberId, memberIds = []) {
  if (!Array.isArray(evidence) || !evidence.length) return []
  const peers = new Set(memberIds.filter((id) => id !== memberId))
  if (!peers.size) return []
  const labels = []
  for (const entry of evidence) {
    const label = labelFor(entry)
    if (!label) continue
    const members = Array.isArray(entry.members) ? entry.members : null
    if (members && (!members.includes(memberId) || !members.some((id) => peers.has(id)))) continue
    labels.push(label)
  }
  return dedupe(labels).map((label) => ({
    text: COPY[label.variant].member,
    weak: COPY[label.variant].weak,
    title: label.title,
  }))
}
