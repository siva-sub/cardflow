import { useEffect, useRef, useState } from 'preact/hooks'
import {
  Camera,
  Upload,
  SwitchCamera,
  Square,
  Zap,
  ZapOff,
  Maximize,
  Minimize,
  LoaderCircle,
  Check,
  CameraOff,
  LayoutGrid,
} from 'lucide-preact'
import { Dialog } from './Dialogs.jsx'
import { ScannerArt } from './Artwork.jsx'
import { monitor } from './capture.js'
import * as store from './store.js'

const hints = {
  search: 'Keep all card edges visible',
  steady: 'Hold steady…',
  capture: 'Captured',
  next: 'Ready for more cards',
  manual: 'Tap the shutter to capture',
}

export function CameraView({ settings, paused, report, count }) {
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
  const [rows, setRows] = useState(1),
    [cols, setCols] = useState(2)
  const [expanded, expand] = useState(false),
    [drag, setDrag] = useState(false)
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
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: side },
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
            : 'No camera available. Check your camera or upload card images instead.',
      )
    }
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    const key = (e) => {
      if (e.key === 'Escape') expand(false)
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
    if (!active) return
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
      wake?.release()
    }
  }, [active, layout])
  useEffect(() => {
    tracker.current?.enable(settings.auto && !paused && !choosing)
  }, [settings.auto, paused, choosing])
  async function light() {
    try {
      await stream.current.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: !torch }] })
      setTorch(!torch)
    } catch {
      setTorch(null)
      report('Flash is not supported by this camera.')
    }
  }
  function upload(files) {
    setError('')
    expand(false)
    setDrag(false)
    const images = Array.from(files).filter((file) => file.type.startsWith('image/'))
    if (!images.length) report('Select a JPG, PNG or other supported image.')
    else store.importFiles(images, layout)
  }
  return (
    <section
      class={`camera ${active ? 'live' : ''} ${expanded ? 'expanded' : ''} ${drag ? 'drag' : ''}`}
      aria-label="Card scanner"
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        upload(e.dataTransfer.files)
      }}
    >
      <video muted playsInline autoPlay ref={video} />
      {choosing && (
        <Dialog title="Card layout" close={() => choose(false)}>
          <p>
            Auto detects separate cards in the camera or an upload. Leave a visible gap between cards.
            For a tightly packed sheet, align one card in each grid cell.
          </p>
          <div class="grid-options">
            {[
              ['Rows', rows, setRows],
              ['Columns', cols, setCols],
            ].map(([label, val, change]) => (
              <label key={label}>
                {label}
                <select value={val} onChange={(e) => change(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <option key={i} value={i}>
                      {i}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div class="actions">
            <button
              class="btn"
              onClick={() => {
                setLayout(null)
                choose(false)
              }}
            >
              Auto detect
            </button>
            <button
              class="btn primary"
              onClick={() => {
                setLayout({ rows, cols })
                choose(false)
              }}
            >
              Use {rows} × {cols} grid
            </button>
          </div>
        </Dialog>
      )}
      {active && layout && (
        <div
          class="grid-lines"
          style={{ backgroundSize: `${100 / layout.cols}% ${100 / layout.rows}%` }}
        />
      )}
      <input
        ref={fileInput}
        hidden
        type="file"
        multiple
        accept="image/*"
        onChange={(e) => {
          upload(e.target.files)
          e.target.value = ''
        }}
      />
      <div class="camera-bar">
        <button
          type="button"
          class="auto"
          role="switch"
          aria-checked={settings.auto}
          onClick={() => store.settings({ auto: !settings.auto })}
        >
          <span class="toggle" />
          Auto capture
        </button>
        <div class="inline">
          <button
            class="cam-icon"
            title="Card layout"
            aria-label="Card layout"
            onClick={() => choose(true)}
          >
            <LayoutGrid />
            {layout ? `${layout.rows}×${layout.cols}` : !active && 'Layout'}
          </button>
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
          {outline.map((points) => (
            <polygon key={points} points={points} vector-effect="non-scaling-stroke" />
          ))}
        </svg>
      )}
      <div class="view">
        {error ? (
          <div role="alert" class="camera-error">
            <CameraOff size={34} />
            {error}
          </div>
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
            {saved ? 'Saved' : hints[hint]}
            {outline?.length > 1 && ` · ${outline.length} detected`}
            {expanded && ` · ${count} total`}
          </div>
          <div class="inline">
            <button
              class="cam-icon"
              aria-label="Upload images"
              onClick={() => fileInput.current.click()}
            >
              <Upload />
            </button>
            <button class="shutter" aria-label="Capture now" onClick={() => tracker.current?.snap()} />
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
            <button class="btn upload" onClick={() => fileInput.current.click()}>
              <Upload />
              Upload<span> images</span>
            </button>
          </div>
          <div class="drop-hint">or drag and drop images here</div>
        </div>
      )}
    </section>
  )
}
