import { useRef, useState } from 'preact/hooks'
import { RotateCw, Check, Undo2 } from 'lucide-preact'
import { rectify } from './capture.js'
import { adjust } from './store.js'

const full = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
]
const clamp = (n) => Math.max(0, Math.min(1, n))
function valid(points) {
  // Preserve winding and reject a folded or vanishing crop.
  return points.every((a, i) => {
    const b = points[(i + 1) % 4],
      c = points[(i + 2) % 4]
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > 0.012
  })
}

export function Crop({ card, side, url, cancel, close }) {
  const img = useRef()
  const [points, setPoints] = useState(full),
    [turns, setTurns] = useState(0)
  const [error, setError] = useState(false),
    [busy, setBusy] = useState(false)
  function move(i, x, y) {
    const next = points.map((p, n) => (n === i ? { x: clamp(x), y: clamp(y) } : p))
    if (valid(next)) setPoints(next)
  }
  async function apply() {
    setBusy(true)
    try {
      const width = img.current.naturalWidth,
        height = img.current.naturalHeight
      const ctx = new OffscreenCanvas(width, height).getContext('2d')
      ctx.drawImage(img.current, 0, 0)
      const corners = points.map((p) => ({ x: width * p.x, y: height * p.y }))
      const flat = rectify(ctx.getImageData(0, 0, width, height), corners)
      const canvas = document.createElement('canvas')
      canvas.width = turns % 2 ? flat.height : flat.width
      canvas.height = turns % 2 ? flat.width : flat.height
      const c = canvas.getContext('2d')
      c.translate(canvas.width / 2, canvas.height / 2)
      c.rotate((turns * Math.PI) / 2)
      c.drawImage(flat, -flat.width / 2, -flat.height / 2)
      await adjust(card, canvas, side)
      close()
    } catch {
      setError(true)
      setBusy(false)
    }
  }
  return (
    <>
      <p>
        Drag the four dots onto the card corners. The corrected image replaces this crop. Text and
        QR codes will be read again; saved field edits are kept.
      </p>
      <div class="crop-area">
        <div
          class="crop-box"
          style={{ transform: `rotate(${turns * 90}deg) scale(${turns % 2 ? 0.62 : 1})` }}
        >
          <img src={url} ref={img} draggable={false} alt="Card to straighten" />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none">
            <polygon
              points={points.map((p) => `${p.x},${p.y}`).join(' ')}
              vector-effect="non-scaling-stroke"
            />
          </svg>
          {points.map(({ x, y }, i) => (
            <button
              key={i}
              aria-label={`Corner ${i + 1}`}
              style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
              onPointerDown={(e) => {
                e.preventDefault()
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                const rect = img.current.getBoundingClientRect()
                let a = (e.clientX - rect.left) / rect.width,
                  b = (e.clientY - rect.top) / rect.height
                for (let k = 0; k < turns; k++) [a, b] = [b, 1 - a]
                move(i, a, b)
              }}
              onKeyDown={(e) => {
                const d = {
                  ArrowLeft: [-1, 0],
                  ArrowRight: [1, 0],
                  ArrowUp: [0, -1],
                  ArrowDown: [0, 1],
                }[e.key]
                if (d) {
                  e.preventDefault()
                  move(i, x + d[0] * 0.01, y + d[1] * 0.01)
                }
              }}
            />
          ))}
        </div>
      </div>
      <div class="pair">
        <button
          class="link"
          onClick={() => {
            setPoints(full)
            setTurns(0)
          }}
        >
          <Undo2 size={17} />
          Reset
        </button>
        <button class="btn" onClick={() => setTurns((turns + 1) % 4)}>
          <RotateCw />
          Rotate
        </button>
      </div>
      {error && <p role="alert">Unable to adjust the image. Try again or cancel.</p>}
      <div class="actions">
        <button class="btn" disabled={busy} onClick={cancel}>
          Cancel
        </button>
        <button class="btn primary" disabled={busy} onClick={apply}>
          <Check />
          Apply & reread
        </button>
      </div>
    </>
  )
}
