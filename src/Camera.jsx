import { useEffect, useRef, useState } from 'preact/hooks'
import {
  Camera,
  ImagePlus,
  SwitchCamera,
  Square,
  Zap,
  ZapOff,
  Maximize,
  Minimize,
  LoaderCircle,
  Check,
  CameraOff,
  FlipHorizontal2,
} from 'lucide-preact'
import { GridLines, LayoutButton, LayoutGuide, LayoutPicker } from './LayoutPicker.jsx'
import { ScannerArt } from './Artwork.jsx'
import { frame, monitor } from './capture.js'
import { isPhoto, usePhotoDrop } from './photos.js'
import { ReviewCrops } from './ReviewCrops.jsx'
import * as store from './store.js'

const hints = {
  search: 'Keep all card edges visible',
  steady: 'Hold steady…',
  capture: 'Captured',
  next: 'Ready for more cards',
  manual: 'Tap the shutter to capture',
}

export function CameraView({ settings, paused, report, count, pairing, startPair, importing }) {
  const video = useRef(),
    fileInput = useRef(),
    tracker = useRef(),
    stream = useRef(),
    ticket = useRef(0)
  const [state, setState] = useState('idle'),
    [hint, setHint] = useState('search')
  const [outline, setOutline] = useState(),
    [error, setError] = useState('')
  const [layout, setLayout] = useState(null),
    [choosing, choose] = useState(false)
  const overlap = layout?.overlap
  const [review, setReview] = useState(null)
  const [expanded, expand] = useState(false)
  const drag = usePhotoDrop(paused || choosing || review || importing ? null : addPhotos)
  const [torch, setTorch] = useState(null),
    [saved, setSaved] = useState(false)
  const [facing, setFacing] = useState('environment')
  const active = state === 'live',
    busy = state === 'request'
  const feedback = useRef()
  const release = () => {
    ticket.current++
    clearTimeout(feedback.current)
    tracker.current?.stop()
    tracker.current = null
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    if (video.current) video.current.srcObject = null
  }
  function stop() {
    release()
    setState('idle')
    setTorch(null)
    setSaved(false)
    setOutline(null)
    setHint('search')
  }
  async function start(side) {
    stop()
    setError('')
    setState('request')
    setFacing(side)
    const request = ticket.current
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error('Camera requires HTTPS and a supported browser.')
      // Ask for a stream shaped like the viewfinder so a portrait camera is not
      // centre-cropped to a narrow band of the cards the user can see.
      const view =
        video.current?.clientWidth && video.current?.clientHeight
          ? video.current.clientWidth / video.current.clientHeight
          : 4 / 3
      const aspectRatio = Math.max(1, Math.min(16 / 9, view))
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: side },
          aspectRatio: { ideal: aspectRatio },
          width: { ideal: 2560 },
          height: { ideal: 1440 },
          frameRate: { ideal: 24, max: 30 },
        },
      })
      if (ticket.current !== request) {
        media.getTracks().forEach((t) => t.stop())
        return
      }
      stream.current = media
      store.prepareReader()
      const track = media.getVideoTracks()[0]
      track.onended = () => {
        if (ticket.current === request) stop()
      }
      video.current.muted = true
      video.current.srcObject = media
      await video.current.play()
      if (ticket.current !== request) return
      if (track.getCapabilities?.().torch) setTorch(false)
      setState('live')
    } catch (e) {
      if (ticket.current !== request) return
      stop()
      setError(
        e.name === 'NotAllowedError'
          ? 'Camera access blocked. Allow the camera in your browser settings, then retry.'
          : !navigator.mediaDevices?.getUserMedia
            ? e.message
            : 'No camera available. Choose Add photos to scan pictures instead.',
      )
    }
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    const key = (e) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) expand(false)
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('keydown', key)
    return () => {
      release()
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    if (pairing) {
      stop()
      expand(false)
    }
  }, [pairing])
  useEffect(() => {
    if (!active || overlap) return
    let wake,
      disposed = false
    navigator.wakeLock
      ?.request('screen')
      .then((lock) => {
        if (disposed) lock.release()
        else wake = lock
      })
      .catch(() => {})
    const scanner = monitor(
      video.current,
      async (canvas) => {
        try {
          await store.capture(canvas)
          if (store.snapshot().settings.vibrate) navigator.vibrate?.(45)
          clearTimeout(feedback.current)
          setSaved(true)
          feedback.current = setTimeout(() => setSaved(false), 800)
        } catch (e) {
          stop()
          report('Card not saved. Check available device storage.')
        }
      },
      (status, corners) => {
        setHint(status)
        setOutline(corners)
      },
      layout,
    )
    tracker.current = scanner
    scanner.enable(settings.auto && !paused && !choosing)
    return () => {
      disposed = true
      scanner.stop()
      if (tracker.current === scanner) tracker.current = null
      wake?.release()
    }
  }, [active, layout])
  useEffect(() => {
    tracker.current?.enable(settings.auto && !paused && !choosing)
  }, [settings.auto, paused, choosing])
  function applyLayout(next) {
    choose(false)
    // Keep the active tracker when reselecting a layout so held cards stay suppressed.
    if (layout?.overlap === next?.overlap && layout?.rows === next?.rows && layout?.cols === next?.cols)
      return
    tracker.current?.stop()
    clearTimeout(feedback.current)
    setSaved(false)
    setOutline(null)
    setHint('search')
    setLayout(next)
  }
  async function light() {
    try {
      await stream.current.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: !torch }] })
      setTorch(!torch)
    } catch {
      setTorch(null)
      report('Flash is not supported by this camera.')
    }
  }
  function addPhotos(files) {
    const images = files.filter(isPhoto)
    if (!images.length) return report('Choose image files, such as JPG or PNG photos.')
    // Stop a running camera or outstanding permission request before reading the batch.
    if (active || busy) stop()
    setError('')
    expand(false)
    if (overlap) {
      setReview(images)
      if (images.length < files.length) report('Skipped non-image files.')
    } else store.importFiles(images, layout, files.length - images.length)
  }
  function shutter() {
    if (!overlap) return tracker.current?.snap()
    if (!video.current?.videoWidth || !video.current.clientWidth) return
    setReview([frame(video.current, 2800)])
  }
  return (
    <section
      class={`camera ${active ? 'live' : ''} ${expanded ? 'expanded' : ''} ${drag ? 'drag' : ''}`}
      aria-label="Card scanner"
    >
      <video muted playsInline autoPlay ref={video} />
      {choosing && <LayoutPicker layout={layout} select={applyLayout} close={() => choose(false)} />}
      {review && <ReviewCrops files={review} close={() => setReview(null)} />}
      {active && layout && !overlap && <GridLines layout={layout} />}
      <input
        ref={fileInput}
        hidden
        type="file"
        aria-label="Card photos"
        multiple
        accept="image/*"
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files)
          e.currentTarget.value = ''
          if (files.length) addPhotos(files)
        }}
      />
      {drag && (
        <div class="photo-overlay" role="status">
          <ImagePlus size={40} />
          <strong>Drop photos to scan</strong>
          <span>{overlap ? 'Review each photo before saving' : 'Add cards to the current session'}</span>
        </div>
      )}
      <div class="camera-bar">
        <button
          type="button"
          class="auto"
          role="switch"
          aria-label="Auto capture"
          disabled={overlap}
          aria-checked={!overlap && settings.auto}
          onClick={() => store.settings({ auto: !settings.auto })}
        >
          <span class="toggle" />
          <span>
            {overlap ? (
              'Manual'
            ) : (
              <>
                Auto<span class="auto-label"> capture</span>
              </>
            )}
          </span>
        </button>
        <div class="inline">
          <LayoutButton
            layout={layout}
            open={() => {
              tracker.current?.enable(false)
              choose(true)
            }}
          />
          {active && torch != null && (
            <button class="cam-icon" aria-label="Toggle flash" onClick={light}>
              {torch ? <Zap /> : <ZapOff />}
            </button>
          )}
          {active && (
            <button
              class="cam-icon"
              aria-label="Switch camera"
              onClick={() => start(facing === 'environment' ? 'user' : 'environment')}
            >
              <SwitchCamera />
            </button>
          )}
          <button
            class="cam-icon"
            aria-label={expanded ? 'Exit expanded view' : 'Expand scanner'}
            onClick={() => expand(!expanded)}
          >
            {expanded ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      {active && !!outline?.length && (
        <svg class="outline" viewBox="0 0 100 100" preserveAspectRatio="none">
          {outline.map((points, i) => (
            <polygon key={`${i}-${points}`} points={points} vector-effect="non-scaling-stroke" />
          ))}
        </svg>
      )}
      <div class="view">
        {error ? (
          <div role="alert" class="camera-error">
            <CameraOff size={34} />
            {error}
          </div>
        ) : layout && !active ? (
          <LayoutGuide layout={layout} />
        ) : (
          !(active && (layout || outline?.length)) && (
            <div class="guide">
              <b />
              <b />
              <b />
              <b />
              {!active && <ScannerArt />}
            </div>
          )
        )}
      </div>
      {active ? (
        <div class="controls live-controls">
          <div class="hint" role="status">
            {saved && <Check size={16} />}
            {overlap
              ? 'Tap the shutter to review cards'
              : saved
                ? 'Saved'
                : hint === 'search' && layout
                  ? layout.rows * layout.cols === 1
                    ? 'Fill the frame with one card'
                    : 'One card per box'
                  : hints[hint]}
            {layout && !overlap
              ? layout.rows * layout.cols > 1 &&
                ` · ${outline?.length || 0}/${layout.rows * layout.cols} boxes`
              : outline?.length > 1 && ` · ${outline.length} detected`}
            {expanded && ` · ${count} total`}
          </div>
          <div class="inline">
            <button
              class="cam-icon"
              aria-label="Add photos"
              title="Add photos"
              onClick={() => fileInput.current.click()}
            >
              <ImagePlus />
            </button>
            <button class="shutter" aria-label="Capture now" onClick={shutter} />
            <button
              class="cam-icon"
              aria-label="Stop camera"
              onClick={() => {
                stop()
                expand(false)
              }}
            >
              <Square fill="white" size={15} />
            </button>
          </div>
        </div>
      ) : (
        <div class="controls">
          <div class="inline">
            <button class="btn primary" onClick={() => (busy ? stop() : start(facing))}>
              {busy ? <LoaderCircle class="spin" /> : <Camera />}
              {busy ? 'Cancel' : error ? 'Retry camera' : 'Start camera'}
            </button>
            <button
              class="btn upload"
              aria-label="Add photos"
              disabled={!!importing}
              onClick={() => fileInput.current.click()}
            >
              <ImagePlus />
              <span class="photo-label">
                Add photos
                <span class="photo-drop">or drag &amp; drop here</span>
              </span>
            </button>
          </div>
          <button class="pair-start" onClick={startPair}>
            <FlipHorizontal2 size={17} />
            Front &amp; back
          </button>
        </div>
      )}
    </section>
  )
}
