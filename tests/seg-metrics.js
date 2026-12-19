import assert from 'node:assert/strict'
// Score predictions and truth on the same normalized grid, including portrait desk scenes.
const W = 800,
  H = 540,
  N = W * H
// Scanline fill mask pieces on the same fixed grid for predictions and truth.
function fill(polys) {
  const mask = new Uint8Array(N)
  for (const poly of polys) {
    assert.ok(poly.every(({ x, y }) => Number.isFinite(x + y)))
    const xs = []
    for (let y = 0; y < H; y++) {
      xs.length = 0
      const at = y + 0.5
      for (let j = 0; j < poly.length; j++) {
        const p = poly[j],
          q = poly[(j + 1) % poly.length]
        if (p.y > at !== q.y > at) xs.push(p.x + ((at - p.y) * (q.x - p.x)) / (q.y - p.y))
      }
      xs.sort((a, b) => a - b)
      const offset = (v) => W * y + Math.max(0, Math.min(W, Math.ceil(v - 0.5)))
      for (let i = 1; i < xs.length; i += 2) mask.fill(1, offset(xs[i - 1]), offset(xs[i]))
    }
  }
  return mask
}
function truthMap(shapes) {
  const ids = new Uint8Array(N)
  for (const [i, poly] of shapes.entries()) {
    const mask = fill([poly])
    for (let j = 0; j < N; j++) if (mask[j]) ids[j] = i + 1
  }
  const visible = Array(shapes.length).fill(0)
  for (const id of ids) if (id) visible[id - 1]++
  assert.ok(visible.every((size) => size > 0), 'A test card is completely obscured')
  return { ids, visible }
}
function measure({ ids, visible }, poly) {
  const pixels = poly instanceof Uint8Array ? poly : fill(poly),
    hits = Array(visible.length).fill(0)
  let size = 0,
    total = 0
  for (let i = 0; i < N; i++)
    if (pixels[i]) {
      size++
      if (ids[i]) {
        hits[ids[i] - 1]++
        total++
      }
    }
  const stats = hits.map((hit, i) => {
    const recall = hit / visible[i],
      purity = hit / (size || 1),
      leak = (total - hit) / (size || 1),
      iou = hit / (visible[i] + size - hit)
    return { recall, purity, leak, iou, clean: recall >= 0.9 && purity >= 0.85 && leak <= 0.05 }
  })
  return { fraction: size / N, stats }
}
// Bipartite matching: a single combined prediction cannot satisfy two cards.
function match(n, found, accept) {
  const owner = new Map()
  function assign(i, seen) {
    for (let j = 0; j < found.length; j++) {
      if (seen.has(j) || !accept(found[j].stats[i])) continue
      seen.add(j)
      if (!owner.has(j) || assign(owner.get(j), seen)) {
        owner.set(j, i)
        return true
      }
    }
    return false
  }
  for (let i = 0; i < n; i++) assign(i, new Set())
  return owner.size
}
function summarize(n, found) {
  const clean = match(n, found, (x) => x.clean),
    half = match(n, found, (x) => x.iou >= 0.5)
  return {
    total: found.length,
    clean,
    half,
    all: clean === n,
    exact: clean === n && found.length === n,
    loose: half === n,
  }
}

export function scoreFrame({ width, height, truth }, quads, seg) {
  const scale = (quad) => quad.map(({ x, y }) => ({ x: (x * W) / width, y: (y * H) / height }))
  const target = truthMap(truth.map(scale))
  const edges = quads.map((q) => measure(target, [scale(q)]))
  const details = (list) => ({
    ...summarize(truth.length, list),
    ok: list.map((c) => c.stats.some((s) => s.clean)),
    best: target.visible.map((_, i) => Math.max(0, ...list.map((c) => c.stats[i].iou))),
  })
  if (!seg) return { edges: details(edges) }
  const labels = Buffer.from(seg.labels, 'base64')
  assert.equal(labels.length, seg.width * seg.height)
  const masks = seg.cards.map(({ id }) => {
    const pixels = new Uint8Array(N)
    for (let y = 0; y < H; y++) {
      const off = Math.floor(((y + 0.5) * seg.height) / H) * seg.width
      for (let x = 0; x < W; x++)
        pixels[W * y + x] = +(labels[off + Math.floor(((x + 0.5) * seg.width) / W)] === id)
    }
    return measure(target, pixels)
  })
  return { edges: details(edges), model: details(masks) }
}

export function summarizeSet(rows) {
  const table = {}
  for (const group of ['single', 'separate', 'touching', 'overlap', 'negative', 'all']) {
    const subset = rows.filter((r) => (group === 'all' ? r.n > 0 : group === r.group))
    if (!subset.length) continue
    for (const key of ['edges', 'model']) {
      const sum = (fn) => subset.reduce((s, r) => s + Number(fn(r)), 0)
      const counts = {
        frames: subset.length,
        cards: sum((r) => r.n),
        detected: sum((r) => r[key].total),
        clean: sum((r) => r[key].clean),
        all: sum((r) => r[key].all),
        exact: sum((r) => r[key].exact),
        half: sum((r) => r[key].half),
      }
      table[group + ' ' + key] = counts
    }
  }
  return table
}
