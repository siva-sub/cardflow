import { warpPerspective } from '@quannqit/doc-scanner'
import { quadAspect, quadSize } from '../node_modules/@quannqit/doc-scanner/dist/geometry.js'
import { locate, densePage, gridQuads, preferCode } from './regions.js'

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.round(w)
  c.height = Math.round(h)
  return c
}

export function fit(image, max = 2350) {
  const s = Math.min(1, max / Math.max(image.width, image.height))
  const c = canvas(image.width * s, image.height * s)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(image, 0, 0, c.width, c.height)
  return c
}

const pixels = (c) =>
  c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height)
export function rectify(image, corners, automatic = false) {
  const options = { maxSide: 2100 }
  // Sample tiny print directly from the source before JPEG encoding. Enlarging
  // the saved JPEG later cannot restore punctuation lost in the first warp.
  if (automatic) {
    const { width, height } = quadSize(corners)
    const aspect = quadAspect(corners, image.width, image.height) || width / height
    if (Math.max(width, height) < 512 && aspect > 0.35 && aspect < 2.8) {
      options.width = Math.round(width * 1.5)
      options.height = Math.round(options.width / aspect)
    }
  }
  const { data, width, height } = warpPerspective(image, corners, options)
  const flat = canvas(width, height)
  flat.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0)
  return flat
}

// Reuse the detector worker for a QR-only check before discarding a dense upload.
async function contactCodes(canvas) {
  const small = fit(canvas, 1350)
  const image = pixels(small)
  const probe = new Worker('./detector.js', { type: 'module' })
  try {
    const quads = await new Promise((resolve, reject) => {
      probe.onmessage = (e) => resolve(e.data)
      probe.onerror = reject
      probe.postMessage({ image, codesOnly: true }, [image.data.buffer])
    })
    return quads.map((q) =>
      q.map(({ x, y }) => ({
        x: (x * canvas.width) / small.width,
        y: (y * canvas.height) / small.height,
      })),
    )
  } finally {
    probe.terminate()
  }
}

export async function fromFile(file, layout) {
  const bitmap = await createImageBitmap(file)
  // Bound full RGBA copies on memory-constrained phones.
  const c = fit(bitmap, matchMedia('(max-width: 850px)').matches ? 2560 : 3400)
  bitmap.close()
  const image = pixels(c)
  let regions = locate(image, layout)
  if (
    !layout &&
    (Math.abs(1 - c.width / c.height) < 0.15 || !regions.length) &&
    densePage(image, gridQuads(image, { rows: 1, cols: 1 })[0])
  ) {
    regions = preferCode(image, regions, await contactCodes(c))
    if (!regions.length) return []
  }
  // If no border is visible, assume an already cropped card.
  return regions.length ? regions.map((corners) => rectify(image, corners, !layout)) : [fit(c)]
}

export function photo(c) {
  const thumb = fit(c, 190).toDataURL('image/jpeg', 0.78)
  return new Promise((resolve, reject) =>
    c.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Image could not be encoded'))
        else resolve({ blob, thumb })
      },
      'image/jpeg',
      0.95,
    ),
  )
}

// Capture the same center crop as the object-fit: cover viewfinder.
export function frame(video, max, target) {
  const vw = video.videoWidth,
    vh = video.videoHeight
  const ratio = video.clientWidth / video.clientHeight
  const w = Math.min(vw, vh * ratio),
    h = Math.min(vh, vw / ratio)
  const scale = Math.min(1, max / Math.max(w, h))
  const width = Math.round(w * scale),
    height = Math.round(h * scale)
  const c = target || canvas(width, height)
  if (c.width !== width || c.height !== height) {
    c.width = width
    c.height = height
  }
  c.getContext('2d', { willReadFrequently: true }).drawImage(
    video,
    (vw - w) / 2,
    (vh - h) / 2,
    w,
    h,
    0,
    0,
    width,
    height,
  )
  return c
}

// Compare rectified ink density, not the background or the absolute location.
// This allows a swap in place without requiring a blank frame between cards.
function fingerprint(image, corners) {
  const { data } = warpPerspective(image, corners, { width: 192, height: 112 })
  const signature = new Float32Array(24 * 14)
  let total = 0,
    high = 0
  for (let y = 4; y < 108; y++) {
    for (let x = 4; x < 188; x++) {
      const i = 4 * (y * 192 + x)
      const edge = Math.abs(data[i + 1] - data[i + 5]) + Math.abs(data[i + 1] - data[i + 769])
      if (edge > 40) high++
      signature[(y >> 3) * 24 + (x >> 3)] += edge
      total += edge
    }
  }
  if (total < 32000 || high < 130) return null
  return signature.map((v) => v / total)
}
function difference(a, b) {
  let total = 0
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i])
  return total
}

export class CaptureGate {
  step(sample, now) {
    if (!sample) {
      this.candidate = null
      if (now - this.seen > 520) this.last = null
      return 'search'
    }
    this.seen = now
    const { signature, corners } = sample
    if (this.last && difference(this.last, signature) < 0.35) {
      this.candidate = null
      return 'next'
    }
    const start = this.candidate
    if (
      !start ||
      difference(start.signature, signature) > 0.34 ||
      corners.some((p, i) => Math.hypot(p.x - start.corners[i].x, p.y - start.corners[i].y) > 16)
    ) {
      this.candidate = { signature, corners, now, frames: 1 }
      return 'steady'
    }
    if (++start.frames < 3 || now - start.now < 270) return 'steady'
    this.last = signature
    this.candidate = null
    return 'capture'
  }
}

export function monitor(video, capture, update, layout, single = false) {
  const small = canvas(480, 360)
  let detector = new Worker('./detector.js', { type: 'module' })
  let timer,
    latest = [],
    enabled = true,
    stopped = false,
    tracks = []
  function snap(items = latest) {
    if (single && items.length > 1) return
    if (!video.videoWidth || !video.clientWidth) return
    const big = frame(video, 2800)
    if (!items.length) {
      if (!layout) capture(big)
      return
    }
    const full = pixels(big)
    for (const item of items) {
      const corners = item.corners.map((p) => ({
        x: (p.x * big.width) / small.width,
        y: (p.y * big.height) / small.height,
      }))
      item.gate.last = item.signature
      capture(rectify(full, corners, !layout))
    }
  }
  function tick() {
    if (stopped) return
    if (video.readyState < 2 || !video.clientWidth || video.paused) {
      timer = setTimeout(tick, 150)
      return
    }
    const image = pixels(frame(video, 550, small))
    if (detector) detector.postMessage({ image, layout, single }, [image.data.buffer])
    else process(locate(image, layout, true))
  }
  detector.onmessage = (e) => process(e.data)
  detector.onerror = () => {
    detector?.terminate()
    detector = null
    tick()
  }
  function process(quads) {
    if (stopped) return
    timer = setTimeout(tick, enabled ? 90 : 240)
    if (video.readyState < 2 || !video.clientWidth || video.paused) return
    const now = performance.now()
    // Recheck on the most recent frame, not a stale snapshot queued behind the detector.
    const image = pixels(frame(video, 550, small))
    const free = new Set(tracks)
    latest = []
    for (const corners of quads) {
      const signature = fingerprint(image, corners)
      if (!signature) continue
      // Match positions one-to-one; detector confidence order can change every frame.
      const x = (corners[0].x + corners[2].x) / 2,
        y = (corners[0].y + corners[2].y) / 2
      const distance = (p) => Math.hypot(p.x - x, p.y - y)
      const prev = [...free].sort((a, b) => distance(a) - distance(b))[0]
      const match = prev && distance(prev) < 68
      if (match) free.delete(prev)
      const gate = match ? prev.gate : new CaptureGate()
      const sample = { gate, corners, signature, x, y, time: now }
      sample.status = enabled && (!single || quads.length === 1) ? gate.step(sample, now) : 'manual'
      latest.push(sample)
    }
    tracks = latest.concat([...free].filter((t) => now - t.time < 600))
    const ready = latest.filter((t) => t.status === 'capture')
    const status = !enabled
      ? 'manual'
      : !latest.length
        ? 'search'
        : latest.some((t) => t.status === 'steady')
          ? 'steady'
          : 'next'
    update(
      status,
      latest.map((t) =>
        t.corners
          .map((p) => `${(100 * p.x) / image.width},${(100 * p.y) / image.height}`)
          .join(' '),
      ),
    )
    if (ready.length) snap(ready)
  }
  // CameraView starts monitoring after play(). Sample the first frame now;
  // tick already retries if the video or its layout isn't ready yet.
  tick()
  return {
    snap,
    enable(value) {
      enabled = value
    },
    stop() {
      stopped = true
      clearTimeout(timer)
      detector?.terminate()
    },
  }
}
