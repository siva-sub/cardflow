// Estimate the paper brightness from the tails of a local histogram. On dark
// stock the paper is the low tail and lettering is bright, not the reverse.
// The input is scratch ImageData, never the canvas used for preview or export.
export function levelLighting({ width, height, data }) {
  const step = Math.max(5, Math.round(Math.max(width, height) / 72))
  const cols = Math.ceil(width / step),
    rows = Math.ceil(height / step)
  const low = [],
    high = [],
    counts = new Uint32Array(256)
  let above = 0,
    below = 0
  for (let y = 0; y < height; y += step) {
    const bottom = Math.min(height, y + step)
    for (let x = 0; x < width; x += step) {
      const right = Math.min(width, x + step)
      counts.fill(0)
      for (let v = y; v < bottom; v++) {
        for (let u = x; u < right; u++) {
          const j = 4 * (v * width + u)
          counts[(data[j] + 2 * data[j + 1] + data[j + 2]) >> 2]++
        }
      }
      const n = (right - x) * (bottom - y)
      let sum = 0,
        k = 0
      const at = (q) => {
        while (sum < n * q && k < 256) sum += counts[k++]
        return k - 1
      }
      const darkest = at(0.07)
      low.push(at(0.13))
      const mid = at(0.5)
      high.push(at(0.87))
      below += mid - darkest
      above += at(0.93) - mid
    }
  }
  const reversed = above > below
  const stock = reversed ? low : high
  const sorted = stock.slice().sort((a, b) => a - b)
  const percentile = (q) => sorted[Math.floor(sorted.length * q)]
  const bright = percentile(0.78),
    shade = percentile(0.13)
  // Ignore even lighting, isolated logos, and ambiguous ink/paper polarity.
  if (
    bright - shade < Math.max(8, 0.36 * bright) ||
    (reversed ? percentile(0.5) > 106 : bright < 53)
  )
    return
  const target = reversed ? Math.max(32, Math.min(60, bright)) : Math.min(245, bright)
  // Use adjacent paper to keep a letter or symbol from setting its own gain.
  const gain = stock.map((value, i) => {
    const col = i % cols,
      row = Math.floor(i / cols),
      near = []
    for (let y = Math.max(0, row - 1); y < Math.min(rows, row + 2); y++) {
      for (let x = Math.max(0, col - 1); x < Math.min(cols, col + 2); x++)
        near.push(stock[y * cols + x])
    }
    near.sort((a, b) => a - b)
    const base = near[Math.floor((near.length - 1) * (reversed ? 0.38 : 0.6))]
    return Math.max(1, Math.min(3.3, target / Math.max(8, 0.85 * base + 0.15 * value)))
  })
  // Interpolate at pixel resolution, without thresholding faint punctuation.
  for (let y = 0; y < height; y++) {
    const v = Math.max(0, y / step - 0.5),
      top = Math.floor(v),
      bottom = Math.min(top + 1, rows - 1),
      fy = v - top
    for (let x = 0; x < width; x++) {
      const u = Math.max(0, x / step - 0.5),
        left = Math.floor(u),
        right = Math.min(left + 1, cols - 1),
        fx = u - left
      const a = gain[top * cols + left] * (1 - fx) + gain[top * cols + right] * fx
      const b = gain[bottom * cols + left] * (1 - fx) + gain[bottom * cols + right] * fx
      const scale = a * (1 - fy) + b * fy,
        i = 4 * (y * width + x)
      data[i] *= scale
      data[i + 1] *= scale
      data[i + 2] *= scale
    }
  }
  return { reversed }
}

export function readingLight(original) {
  const { width, height } = original
  const unchanged = { page: original, detector: original, reversed: false }
  if (Math.min(width, height) < 96 || Math.max(width, height) > 2800 || width * height > 5000000)
    return unchanged
  const pixels = original.getContext('2d').getImageData(0, 0, width, height)
  const lighting = levelLighting(pixels)
  if (!lighting) return unchanged
  const page = new OffscreenCanvas(width, height)
  page.getContext('2d').putImageData(pixels, 0, 0)
  // Bright lettering already stands out on dark paper. Remapping it before
  // detection can cut the first character off an otherwise legible line.
  return { page, detector: lighting.reversed ? original : page, reversed: lighting.reversed }
}
