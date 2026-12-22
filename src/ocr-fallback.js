// Low-confidence fallback recognizer policy (PP-OCRv6 small rec).
// Pure helpers so the gating rules can be unit-tested without loading ONNX.
//
// The shipped recognizers are accurate on clean lines and are the fast path.
// A small second recognizer is tried only where it can plausibly help:
//   * lines whose shipped confidence is below 0.88 and whose shipped text has
//     no Hangul (PP-OCRv6 small is much weaker on Korean; never replace it);
//   * on a card triggered by >= 3 low-confidence lines or mean confidence
//     below 0.85, every non-Hangul line, again only when the new reading is at
//     least 0.03 more confident than the shipped one.
// This is the rule validated on 42 verified real sides (19/42 -> 22/42 exact
// contacts, 14 field gains, 0 losses; see .cache/card-training/ocr-audit/).

export const V6_LOW_CONF = 0.88
export const V6_TRIGGER_LINES = 3
export const V6_TRIGGER_MEAN = 0.85
export const V6_MARGIN = 0.03
export const HANGUL = /\p{Script=Hangul}/u

// Returns the trigger state and the indices (into the non-empty lines array)
// that the fallback recognizer should attempt.
export function v6FallbackTargets(lines = []) {
  const live = lines.filter((l) => l.text && l.text.length > 0)
  if (!live.length) return { triggered: false, low: 0, mean: 0, targets: [] }
  const conf = (l) => (Number.isFinite(l.confidence) ? l.confidence : 0)
  const confs = live.map(conf)
  const low = confs.filter((c) => c < V6_LOW_CONF).length
  const mean = confs.reduce((a, b) => a + b, 0) / confs.length
  const triggered = low >= V6_TRIGGER_LINES || mean < V6_TRIGGER_MEAN
  const targets = []
  live.forEach((line, i) => {
    if (HANGUL.test(line.text)) return
    if (!triggered && confs[i] >= V6_LOW_CONF) return
    targets.push(i)
  })
  return { triggered, low, mean, targets }
}

// Replace only when the fallback reading is clearly more confident.
export const shouldReplaceV6 = (shippedConfidence, candidateConfidence) =>
  Number.isFinite(candidateConfidence) &&
  Number.isFinite(shippedConfidence) &&
  candidateConfidence >= shippedConfidence + V6_MARGIN
