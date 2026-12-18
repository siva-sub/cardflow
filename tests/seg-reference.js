import { readFile } from 'node:fs/promises'
import { fixtures } from './field-controls.js'
import { scenes } from './scenes.js'

export const themes = ['desk', 'paper', 'wood', 'linen']
// [horizontal offset in widths, vertical offset in heights, angle, width in px]
const pair = (x, y, tilt = 0, width = 655) => [
  [-x / 2, -y / 2, -tilt, width],
  [x / 2, y / 2, tilt, width],
]
export const plans = {
  negative: [],
  single: [[0, 0, -6, 965]],
  apart: pair(1.13, 0),
  tilted: pair(1.22, 0.45, 11, 610),
  grid: [
    [-0.56, -0.6, 0, 620],
    [0.56, -0.6, 0, 620],
    [-0.56, 0.6, 0, 620],
    [0.56, 0.6, 0, 620],
  ],
  touching: pair(1, 0, 0, 660),
  light: pair(0.8, 0.5, 0, 750),
  deep: pair(0.5, 0.5, 0, 830),
  crossed: pair(0.64, 0.46, 14, 770),
  fan: [
    [-0.59, -0.45, -12, 625],
    [0, 0, 0, 625],
    [0.59, 0.45, 12, 625],
  ],
}
// Holdout: new offsets/angles, matching card coordinates with the drawing order reversed.
export const reverse = {
  light: pair(0.73, 0.42, 0, 715),
  deep: pair(0.54, 0.34, 0, 790),
  crossed: pair(0.53, 0.57, 18, 755),
  fan: [
    [-0.57, 0.41, -9, 605],
    [0, 0, 0, 605],
    [0.57, -0.41, 9, 605],
  ],
}
export async function images() {
  await scenes()
  const base = await Promise.all(
    ['dist/sample.png', 'test-results/alex.png', 'test-results/document.png'].map(async (p) =>
      (await readFile(p)).toString('base64'),
    ),
  )
  const controls = await fixtures()
  return [...base, ...controls.map((item) => item.bytes.toString('base64'))]
}

// Executed inside the isolated, disconnected Chromium tab.
export async function draw({ theme, variant, plan, name, flip }) {
  const width = 1600,
    height = 1080,
    canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let seed = 4893 + 17 * variant
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  ctx.fillStyle = ['#545455', '#dddcd8', '#976647', '#b4aea7'][variant]
  ctx.fillRect(0, 0, width, height)
  if (theme === 'paper') ctx.drawImage(window.images[2], 0, 0, width, height)
  if (theme === 'wood') {
    for (let j = 0; j < 3400; j++) {
      ctx.beginPath()
      const y = height * rand(),
        t = rand() * 68 - 34
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(300, y + t, 913, y - t, width, y + t)
      ctx.strokeStyle = rand() > 0.6 ? '#ffe2ba12' : '#411d1517'
      ctx.lineWidth = rand() * 2
      ctx.stroke()
    }
    for (const y of [182, 554, 926]) {
      ctx.fillStyle = '#42241975'
      ctx.fillRect(0, y, width, 4)
    }
  }
  if (theme === 'linen') {
    ctx.fillStyle = '#76655438'
    for (let i = 0; i < width; i += 4) {
      ctx.fillRect(i, 0, 1, height)
      ctx.fillRect(0, i, width, 1)
    }
  }
  // Two cards with scannable QR and six with only printed fields; no user data.
  const sets = [
    [0, 1, 3, 8],
    [8, 13, 1, 0],
    [18, 23, 7, 22],
    [4, 6, 14, 19],
  ]
  const truth = []
  const layers = [...plan.entries()]
  if (flip) layers.reverse()
  for (const [i, [ox, oy, deg, w]] of layers) {
    const h = (w * 17) / 30,
      angle = variant === 3 ? -4 : 0
    const image = window.images[sets[variant][i]]
    ctx.save()
    ctx.translate(width / 2, height / 2)
    ctx.rotate((angle * Math.PI) / 180)
    if (variant === 3) ctx.transform(0.965, 0, 0.07, 0.97, 0, 0)
    ctx.translate(ox * w, oy * h)
    ctx.rotate((deg * Math.PI) / 180)
    const mat = ctx.getTransform()
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) => {
      const p = mat.transformPoint({ x: (x * w) / 2, y: (y * h) / 2 })
      return { x: p.x, y: p.y }
    })
    if (corners.some(({ x, y }) => x < 1 || x > width - 1 || y < 1 || y > height - 1))
      throw Error('unexpected clipped card: ' + name)
    truth.push(corners)
    ctx.shadowColor = 'rgba(19,14,11,.55)'
    ctx.shadowOffsetX = 4
    ctx.shadowOffsetY = 7
    ctx.shadowBlur = 10
    ctx.drawImage(image, -w / 2, -h / 2, w, h)
    ctx.restore()
  }
  const light = ctx.createLinearGradient(0, 0, width, height)
  light.addColorStop(0, '#ffe6b509')
  light.addColorStop(1, variant === 3 ? '#0e223446' : '#10090915')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, width, height)
  const pix = ctx.getImageData(0, 0, width, height)
  for (let i = 0; i < pix.data.length; i += 4) {
    const noise = (rand() - 0.5) * (variant === 3 ? 13 : 5)
    for (let k = 0; k < 3; k++) pix.data[i + k] += noise
  }
  ctx.putImageData(pix, 0, 0)
  const blob = await canvas.convertToBlob({
    type: 'image/jpeg',
    quality: variant === 3 ? 0.82 : 0.94,
  })
  return {
    name,
    theme,
    width,
    height,
    truth,
    jpeg: new Uint8Array(await blob.arrayBuffer()).toBase64(),
  }
}
