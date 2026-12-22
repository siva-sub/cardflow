import { useEffect, useRef, useState } from 'preact/hooks'
import { Check, LoaderCircle, Square } from 'lucide-preact'
import { Dialog } from './Dialogs.jsx'
import { cropDetectedCard } from './card-crop-multi.js'
import { fit, scanForReview } from './capture.js'
import * as store from './store.js'

// Review one still at a time. Never fall back to a whole pile as a single contact.
export function ReviewCrops({ files, close }) {
  const [index, setIndex] = useState(0)
  return (
    <ReviewPhoto
      key={index}
      source={files[index]}
      close={close}
      progress={files.length > 1 ? `${index + 1} of ${files.length}` : ''}
      next={index + 1 === files.length ? close : () => setIndex(index + 1)}
    />
  )
}

function ReviewPhoto({ source, close, next, progress }) {
  const [scan, setScan] = useState(null)
  const [selected, setSelected] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const sid = useRef(store.active().id)
  useEffect(() => {
    let stopped = false
    // Warm the OCR worker while the cards are being separated and reviewed, so
    // the first saved crop does not pay the whole reader cold start.
    store.prepareReader()
    const failed = () => {
      if (!stopped)
        setError('Could not separate this image. Try a smaller photo or switch to Auto detect.')
    }
    async function load() {
      const bmp = await createImageBitmap(source)
      if (stopped) {
        bmp.close()
        return
      }
      const original = fit(bmp, 2800)
      bmp.close()
      try {
        const result = await scanForReview(original, { timeout: 30000 })
        if (stopped) return
        const mask = { width: result.width, height: result.height, labels: result.labels }
        const cards = result.cards || []
        const previews = cards
          .map((card) => {
            const crop = cropDetectedCard(original, mask, card, { limit: 640, minSide: 0 })
            return crop ? { id: card.id, src: crop.toDataURL('image/jpeg', 0.9) } : null
          })
          .filter(Boolean)
        setScan({ original, mask, cards, previews, total: previews.length })
      } catch {
        failed()
      }
    }
    load().catch(failed)
    return () => {
      stopped = true
    }
  }, [source])
  async function save() {
    if (saving || !selected.length) return
    setSaving(true)
    setError('')
    try {
      for (const id of selected) {
        const card = scan.cards.find((c) => c.id === id)
        const crop = card ? cropDetectedCard(scan.original, scan.mask, card) : null
        if (crop) await store.capture(crop, sid.current)
        setScan((prev) => ({ ...prev, previews: prev.previews.filter((p) => p.id !== id) }))
        setSelected((prev) => prev.filter((n) => n !== id))
      }
      next()
    } catch {
      setSaving(false)
      setError(
        'Could not save all cards. Check device storage. Any saved cards are already in your list.',
      )
    }
  }
  const previews = scan?.previews || []
  const allSelected = previews.length > 0 && selected.length === previews.length
  return (
    <Dialog title="Review cards" close={() => !saving && close()} wide>
      {progress && <p>{progress}</p>}
      {error && <p role="alert">{error}</p>}
      {!error && !scan && (
        <div class="notice" role="status">
          <LoaderCircle class="spin" />
          Separating cards on this device…
        </div>
      )}
      {scan &&
        (previews.length ? (
          <>
            <div class="review-note">
              <p>
                Found {previews.length} {previews.length === 1 ? 'card' : 'cards'}. Select the cards
                to save. Check for mixed or missing details. If something is covered, scan that card
                separately.
              </p>
              {previews.length > 1 && (
                <button
                  class="link review-all"
                  disabled={saving}
                  onClick={() => setSelected(allSelected ? [] : previews.map((p) => p.id))}
                >
                  {allSelected ? 'Clear selection' : `Select all ${previews.length}`}
                </button>
              )}
            </div>
            <div class={`mask-grid${previews.length > 6 ? ' many' : ''}`}>
              {previews.map(({ id, src }) => {
                const keep = selected.includes(id)
                return (
                  <button
                    key={id}
                    disabled={saving}
                    aria-pressed={keep}
                    onClick={() =>
                      setSelected(keep ? selected.filter((n) => n !== id) : [...selected, id])
                    }
                  >
                    <img alt="" src={src} />
                    <span>
                      {keep ? <Check size={17} /> : <Square size={15} />}Card {id}
                    </span>
                  </button>
                )
              })}
            </div>
          </>
        ) : (
          <p role="status">No cards found. Spread them apart or switch to Auto detect.</p>
        ))}
      <div class="actions">
        <button class="btn" disabled={saving} onClick={next}>
          {progress ? 'Skip photo' : 'Cancel'}
        </button>
        {!!previews.length && (
          <button class="btn primary" disabled={saving || !selected.length} onClick={save}>
            {saving
              ? 'Saving…'
              : selected.length
                ? `Save ${selected.length} card${selected.length === 1 ? '' : 's'}`
                : 'Select cards'}
          </button>
        )}
      </div>
    </Dialog>
  )
}
