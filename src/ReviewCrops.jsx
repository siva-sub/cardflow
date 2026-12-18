import { useEffect, useRef, useState } from 'preact/hooks'
import { Check, LoaderCircle, Square } from 'lucide-preact'
import { Dialog } from './Dialogs.jsx'
import { cropCard } from './card-crop.js'
import { fit } from './capture.js'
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
    let worker,
      stopped = false,
      timeout
    const release = () => {
      clearTimeout(timeout)
      worker?.terminate()
    }
    const failed = () => {
      release()
      if (!stopped)
        setError(
          'Could not separate this image. Try a smaller photo or switch to Auto detect with space between cards.',
        )
    }
    async function load() {
      const bmp = await createImageBitmap(source)
      if (stopped) {
        bmp.close()
        return
      }
      const original = fit(bmp, 2800)
      bmp.close()
      const input = await createImageBitmap(original)
      if (stopped) {
        input.close()
        return
      }
      worker = new Worker('./segment.js', { type: 'module' })
      timeout = setTimeout(failed, 30000)
      worker.onerror = (event) => {
        event.preventDefault()
        failed()
      }
      worker.onmessage = ({ data: mask }) => {
        release()
        if (stopped) return
        if (!mask) return failed()
        try {
          const previews = mask.cards.map(({ id }) => ({
            id,
            src: cropCard(original, mask, id, 640).toDataURL('image/jpeg', 0.9),
          }))
          setScan({ original, mask, previews })
        } catch {
          failed()
        }
      }
      worker.postMessage(input, [input])
    }
    load().catch(failed)
    return () => {
      stopped = true
      release()
    }
  }, [source])
  async function save() {
    if (saving || !selected.length) return
    setSaving(true)
    setError('')
    try {
      for (const id of selected) {
        await store.capture(cropCard(scan.original, scan.mask, id), sid.current)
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
        (scan.previews.length ? (
          <>
            <p>
              Select the cards to save. Check for mixed or missing details. If something is covered,
              scan that card separately.
            </p>
            <div class="mask-grid">
              {scan.previews.map(({ id, src }) => {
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
        {!!scan?.previews.length && (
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
