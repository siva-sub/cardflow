import { useEffect, useRef, useState } from 'preact/hooks'
import { RotateCw, Check, Undo2, ImagePlus } from 'lucide-preact'
import { rectify, fit, sourceRef } from './capture.js'
import { adjust, sourceFor } from './store.js'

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

async function canvasFromBlob(blob) {
  const bitmap = await createImageBitmap(blob)
  const c = document.createElement('canvas')
  c.width = bitmap.width
  c.height = bitmap.height
  c.getContext('2d').drawImage(bitmap, 0, 0)
  bitmap.close?.()
  return c
}
async function canvasFromUrl(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  const c = document.createElement('canvas')
  c.width = image.naturalWidth
  c.height = image.naturalHeight
  c.getContext('2d').drawImage(image, 0, 0)
  return c
}

// Crop & rotate edits the full original photo/frame when it was retained, so
// corners can be dragged outward to recover area the automatic crop missed.
// Old cards without a source show the saved crop and can load their original
// photo; that source is only stored when Apply succeeds.
export function Crop({ card, side, url, cancel, close }) {
  const img = useRef()
  const chooser = useRef()
  const localUrl = useRef()
  const initial = useRef(full)
  const [loaded, setLoaded] = useState(null)
  const [points, setPoints] = useState(full)
  const [turns, setTurns] = useState(0)
  const [initTurns, setInitTurns] = useState(0)
  const [chosen, setChosen] = useState(null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true,
      owned
    setLoaded(null)
    setChosen(null)
    setError(false)
    const fallback = async () => {
      try {
        const canvas = await canvasFromUrl(url)
        if (!alive) return
        setLoaded({ kind: 'crop', url, canvas })
        initial.current = full
        setPoints(full)
        setTurns(0)
        setInitTurns(0)
      } catch {
        if (alive) setError(true)
      }
    }
    sourceFor(card, side)
      .then(async (found) => {
        if (!alive) return
        if (found?.blob) {
          try {
            const canvas = await canvasFromBlob(found.blob)
            if (!alive) return
            owned = URL.createObjectURL(found.blob)
            const storedPoints = (found.quad?.length === 4 ? found.quad : full).map(([x, y]) => ({
              x: clamp(x),
              y: clamp(y),
            }))
            // A damaged or folded stored quad falls back to the whole frame.
            const quad = valid(storedPoints) ? storedPoints : full.map((p) => ({ ...p }))
            const start = ((found.turns || 0) % 4 + 4) % 4
            setLoaded({ kind: 'source', url: owned, canvas, meta: found })
            initial.current = quad
            setPoints(quad)
            setTurns(start)
            setInitTurns(start)
            return
          } catch {
            /* fall through to the saved crop */
          }
        }
        await fallback()
      })
      .catch(() => {
        if (alive) fallback()
      })
    return () => {
      alive = false
      if (owned) URL.revokeObjectURL(owned)
    }
  }, [card.id, side, url])

  useEffect(
    () => () => {
      if (localUrl.current) URL.revokeObjectURL(localUrl.current)
    },
    [],
  )

  function move(i, x, y) {
    const next = points.map((p, n) => (n === i ? { x: clamp(x), y: clamp(y) } : p))
    if (valid(next)) setPoints(next)
  }
  function reset() {
    setPoints(initial.current.map((p) => ({ ...p })))
    setTurns(initTurns)
  }
  function wholePhoto() {
    setPoints(full.map((p) => ({ ...p })))
    setTurns(0)
  }
  async function choose(e) {
    const file = e.currentTarget.files?.[0]
    e.currentTarget.value = ''
    if (!file) return
    setError(false)
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = fit(bitmap, 3400)
      bitmap.close?.()
      const blob = await new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image could not be encoded'))), 'image/jpeg', 0.9),
      )
      if (localUrl.current) URL.revokeObjectURL(localUrl.current)
      const local = URL.createObjectURL(blob)
      localUrl.current = local
      setChosen({ blob, canvas, width: canvas.width, height: canvas.height })
      setLoaded({ kind: 'source', url: local, canvas })
      initial.current = full
      setPoints(full)
      setTurns(0)
      setInitTurns(0)
    } catch {
      setError(true)
    }
  }
  async function apply() {
    if (!loaded?.canvas) return
    setBusy(true)
    setError(false)
    try {
      let sourceUpdate = null
      if (loaded.kind === 'source') {
        // A freshly chosen original gets a new id and blob; a retained source
        // only updates its region and turns.
        const id = chosen
          ? sourceRef(
              loaded.canvas,
              full.map((p) => ({ x: p.x * loaded.canvas.width, y: p.y * loaded.canvas.height })),
            )?.id
          : loaded.meta?.id
        if (id)
          sourceUpdate = {
            id,
            quad: points.map((p) => [Math.round(p.x * 10000) / 10000, Math.round(p.y * 10000) / 10000]),
            width: loaded.canvas.width,
            height: loaded.canvas.height,
            turns,
            ...(chosen ? { blob: chosen.blob } : {}),
          }
      }
      const width = loaded.canvas.width,
        height = loaded.canvas.height
      const ctx = loaded.canvas.getContext('2d', { willReadFrequently: true })
      const corners = points.map((p) => ({ x: width * p.x, y: height * p.y }))
      const flat = rectify(ctx.getImageData(0, 0, width, height), corners)
      const canvas = document.createElement('canvas')
      canvas.width = turns % 2 ? flat.height : flat.width
      canvas.height = turns % 2 ? flat.width : flat.height
      const c = canvas.getContext('2d')
      c.translate(canvas.width / 2, canvas.height / 2)
      c.rotate((turns * Math.PI) / 2)
      c.drawImage(flat, -flat.width / 2, -flat.height / 2)
      await adjust(card, canvas, side, sourceUpdate)
      close()
    } catch {
      setError(true)
      setBusy(false)
    }
  }
  return (
    <>
      {loaded?.kind === 'source' && (
        <p class="crop-hint">
          Full original photo ({loaded.canvas.width} × {loaded.canvas.height}). Drag the four dots onto the card
          corners; move them outward to include more of the photo. The corrected image replaces this
          crop. Text and QR codes will be read again; saved field edits are kept.
        </p>
      )}
      {loaded?.kind === 'crop' && (
        <div class="crop-note">
          <p>Showing the saved crop. Choose the original photo to extend the crop.</p>
          <button class="btn" type="button" onClick={() => chooser.current?.click()}>
            <ImagePlus size={17} />
            Choose original photo
          </button>
          <input
            ref={chooser}
            hidden
            type="file"
            accept="image/*"
            aria-label="Choose original photo"
            onChange={choose}
          />
        </div>
      )}
      {!loaded && !error && <p class="crop-hint">Loading original photo…</p>}
      {loaded && (
        <div class="crop-area">
          <div
            class="crop-box"
            style={{ transform: `rotate(${turns * 90}deg) scale(${turns % 2 ? 0.62 : 1})` }}
          >
            <img src={loaded.url} ref={img} draggable={false} alt="Card to straighten" />
            <svg viewBox="0 0 1 1" preserveAspectRatio="none">
              <polygon
                points={points.map((p) => `${p.x},${p.y}`).join(' ')}
                vector-effect="non-scaling-stroke"
              />
            </svg>
            {points.map(({ x, y }, i) => (
              <button
                key={i}
                type="button"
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
      )}
      <div class="crop-tools">
        <button class="link" type="button" disabled={!loaded} onClick={reset}>
          <Undo2 size={17} />
          Reset
        </button>
        <button class="btn" type="button" disabled={!loaded} onClick={() => setTurns((turns + 1) % 4)}>
          <RotateCw />
          Rotate
        </button>
        {loaded?.kind === 'source' && (
          <button class="btn" type="button" onClick={wholePhoto}>
            Whole photo
          </button>
        )}
      </div>
      {error && <p role="alert">Unable to adjust the image. Try again or cancel.</p>}
      <div class="actions">
        <button class="btn" type="button" disabled={busy} onClick={cancel}>
          Cancel
        </button>
        <button class="btn primary" type="button" disabled={busy || !loaded} onClick={apply}>
          <Check />
          Apply & reread
        </button>
      </div>
    </>
  )
}
