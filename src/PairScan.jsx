import { useEffect, useRef, useState } from 'preact/hooks'
import { ArrowLeft, Camera, Check, FlipHorizontal2, RotateCcw, Square, Upload } from 'lucide-preact'
import { Dialog } from './Dialogs.jsx'
import { fromFile, monitor, photo } from './capture.js'
import { saveBoth } from './store.js'
import './sides.css'

// Keep both sides private to this draft until the user sees and confirms the pair.
export function PairScan({ card, close, report, goBack, settings }) {
  const [front, setFront] = useState(card),
    [back, setBack] = useState()
  const [live, setLive] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [hint, setHint] = useState(''),
    [outline, setOutline] = useState([])
  const input = useRef(),
    video = useRef(),
    tracker = useRef(),
    stream = useRef(),
    locked = useRef(false),
    generation = useRef(0)
  const nextSide = useRef(front ? 'back' : 'front')
  function stop() {
    generation.current++
    tracker.current?.stop()
    tracker.current = null
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    if (video.current) video.current.srcObject = null
    setLive(false)
    setOutline([])
    setHint('')
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  async function take(read) {
    if (locked.current || !nextSide.current) return
    setError('')
    locked.current = true
    setBusy(true)
    try {
      const found = await read()
      const canvas = found?.canvas || found
      const shot = await photo(canvas)
      // Keep the original frame/photo and the region used for each side so the
      // pair can be re-cropped from the full image later.
      if (found?.source) {
        shot.source = found.source
        shot.quad = found.quad
      }
      if (nextSide.current === 'front') {
        setFront(shot)
        nextSide.current = 'back'
      } else {
        setBack(shot)
        nextSide.current = null
        stop()
      }
      if (settings.vibrate) navigator.vibrate?.(40)
    } catch (err) {
      setError(
        err.message === 'Choose one card'
          ? 'More than one card found. Use one photo per side.'
          : 'Could not read that image. Try another photo.',
      )
    } finally {
      locked.current = false
      setBusy(false)
    }
  }
  async function start() {
    const ticket = ++generation.current
    setBusy(true)
    setError('')
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 2560 },
          height: { ideal: 1440 },
        },
        audio: false,
      })
      if (ticket !== generation.current) {
        media.getTracks().forEach((t) => t.stop())
        return
      }
      stream.current = media
      media.getVideoTracks()[0].onended = stop
      video.current.muted = true
      video.current.srcObject = media
      await video.current.play()
      if (ticket !== generation.current) return
      setLive(true)
      const scanner = monitor(
        video.current,
        (item) => take(() => item),
        (status, points) => {
          setOutline(points)
          setHint(
            points.length > 1
              ? 'Show only one card'
              : status === 'steady'
                ? 'Hold steady…'
                : status === 'manual'
                  ? 'Tap the shutter'
                  : status === 'next'
                    ? 'Flip to the other side'
                    : 'Show all four edges',
          )
        },
        null,
        true,
      )
      tracker.current = scanner
      scanner.enable(settings.auto)
    } catch {
      if (ticket === generation.current) {
        stop()
        setError('Camera unavailable. Allow camera access or upload a photo.')
      }
    } finally {
      setBusy(false)
    }
  }
  function retake(side) {
    stop()
    setError('')
    setBack(null)
    nextSide.current = side
    if (side === 'front') setFront(null)
  }
  async function finish() {
    setBusy(true)
    try {
      await saveBoth(front, back, card)
      close()
      report('Both sides saved as one card')
    } catch {
      setBusy(false)
      setError('Could not save both sides. Check available storage.')
    }
  }
  const side = front ? 'back' : 'front'
  return (
    <Dialog title="Front & back" close={close}>
      <div class="pair-scan">
        <div class="side-previews">
          {[
            ['Front', front],
            ['Back', back],
          ].map(([label, image]) => (
            <div key={label} class={label.toLowerCase() === side && !back ? 'target-side' : ''}>
              <span>
                {image && <Check size={15} />}
                {label}
              </span>
              {image ? (
                <img src={image.thumb} alt={`${label} preview`} />
              ) : (
                <FlipHorizontal2 size={30} />
              )}
            </div>
          ))}
        </div>
        <p role="status">
          {back
            ? 'Check both sides belong to the same card.'
            : front
              ? 'Flip the card. Capture the back to add it to the same contact.'
              : 'Start with the front. Show just one card at a time.'}
        </p>
        <div class={`camera pair-view ${live ? 'live' : ''}`} hidden={!live}>
          <video muted playsInline autoPlay ref={video} />
          <svg class="outline" viewBox="0 0 100 100" preserveAspectRatio="none">
            {outline.length === 1 && (
              <polygon points={outline[0]} vector-effect="non-scaling-stroke" />
            )}
          </svg>
          <div class="hint">{hint}</div>
          <div class="inline">
            <button class="cam-icon" aria-label="Upload side" onClick={() => input.current.click()}>
              <Upload />
            </button>
            <button
              class="shutter"
              aria-label="Capture side"
              disabled={busy || outline.length > 1}
              onClick={() => tracker.current?.snap()}
            />
            <button class="cam-icon" aria-label="Stop side camera" onClick={stop}>
              <Square fill="white" />
            </button>
          </div>
        </div>
        <input
          type="file"
          aria-label="Side photo"
          ref={input}
          hidden
          accept="image/*"
          onChange={(e) => {
            const file = e.currentTarget.files[0]
            e.currentTarget.value = ''
            if (!file) return
            stop()
            take(async () => {
              const crops = await fromFile(file, null)
              if (crops.length > 1) throw new Error('Choose one card')
              return crops[0] || (await fromFile(file, { rows: 1, cols: 1 }))[0]
            })
          }}
        />
        {error && <p role="alert">{error}</p>}
        {back ? (
          <button class="btn primary" disabled={busy} onClick={finish}>
            <Check />
            Save both sides
          </button>
        ) : (
          !live && (
            <div class="side-actions">
              <button class="btn primary" disabled={busy} onClick={start}>
                <Camera />
                Scan {side}
              </button>
              <button class="btn" disabled={busy} onClick={() => input.current.click()}>
                <Upload />
                Upload {side}
              </button>
            </div>
          )
        )}
        <div class="pair">
          {card ? (
            <button class="link" disabled={busy} onClick={goBack}>
              <ArrowLeft size={16} />
              Review card
            </button>
          ) : (
            front && (
              <button class="link" disabled={busy} onClick={() => retake('front')}>
                <RotateCcw size={15} />
                Start over
              </button>
            )
          )}
          {back && (
            <button class="link end" disabled={busy} onClick={() => retake('back')}>
              <RotateCcw size={15} />
              Retake back
            </button>
          )}
        </div>
      </div>
    </Dialog>
  )
}
