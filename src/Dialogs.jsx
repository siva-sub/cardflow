import { useEffect, useState, useRef } from 'preact/hooks'
import { getCountries, getCountryCallingCode } from 'libphonenumber-js/min'
import { X, Check, Trash2, RefreshCw, Download, Info, ShieldCheck, Scan } from 'lucide-preact'
import { Crop } from './Crop.jsx'
import { PickText } from './PickText.jsx'
import { Tour } from './Tour.jsx'
import { QRSource } from './QRSource.jsx'
import { labels, scriptNames } from './contacts.js'
import { withEdits, sideKey } from './sides.js'
import { storedName } from './printedName.js'
import * as store from './store.js'

export function Dialog({ title, close, children, wide }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      class={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div class="sheet">
        <div class="sheet-head">
          <h2>{title}</h2>
          <button class="icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function SessionName({ session, close, done }) {
  const [name, setName] = useState(session?.name || '')
  const submit = async (e) => {
    e.preventDefault()
    if (session) await store.rename(session, name)
    else await store.newSession(name)
    done()
  }
  return (
    <Dialog title={session ? 'Rename session' : 'New session'} close={close}>
      <form onSubmit={submit}>
        {!session && <p>Your current scans will stay in Sessions. You can resume them at any time.</p>}
        <label>
          Session name
          <input
            autoFocus
            maxLength={90}
            value={name}
            placeholder="e.g. Design conference"
            onInput={(e) => setName(e.target.value)}
          />
        </label>
        <div class="actions">
          <button class="btn" type="button" onClick={close}>
            Cancel
          </button>
          <button class="btn primary" disabled={!!session && !name.trim()}>
            {session ? 'Save name' : 'Start session'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function Settings({ close, settings, updates }) {
  const { offline, status, available, check } = updates
  const names = new Intl.DisplayNames(['en'], { type: 'region' })
  const countries = getCountries()
    .map((c) => [c, names.of(c)])
    .sort((a, b) => a[1].localeCompare(b[1]))
  return (
    <Dialog title="Settings" close={close}>
      <div class="stack">
        <label class="pair">
          Auto capture
          <input
            type="checkbox"
            checked={settings.auto}
            onChange={(e) => store.settings({ auto: e.target.checked })}
          />
        </label>
        {navigator.vibrate && (
          <label class="pair">
            Vibrate on capture
            <input
              type="checkbox"
              checked={settings.vibrate}
              onChange={(e) => store.settings({ vibrate: e.target.checked })}
            />
          </label>
        )}
        <label>
          Printed text
          <select value={settings.mode} onChange={(e) => store.settings({ mode: e.target.value })}>
            <option value="auto">Auto · Latin, Chinese, Korean</option>
            <option value="latin">Latin only · fastest</option>
            <option value="zh">Chinese + Latin</option>
            <option value="ko">Korean + Latin</option>
          </select>
        </label>
        <p class="small">
          Auto checks each line separately. For best results, use horizontal print. Chinese coverage is
          mainly Simplified.
        </p>
        <label class="pair">
          Visual field detection
          <input
            type="checkbox"
            checked={settings.visual !== false}
            onChange={(e) => store.settings({ visual: e.currentTarget.checked })}
          />
        </label>
        <p class="small">
          Use the on-device layout model for incomplete business cards. Turn it off for faster scanning.
        </p>
        <label>
          Default country for local numbers
          <select value={settings.region} onChange={(e) => store.settings({ region: e.target.value })}>
            <option value="">Keep local numbers as printed</option>
            {countries.map(([c, name]) => (
              <option key={c} value={c}>
                {name} (+{getCountryCallingCode(c)})
              </option>
            ))}
          </select>
        </label>
        <p class="small">
          Used to format numbers without a country code and match contacts. Numbers with a country code
          are kept international.
        </p>
        <div class="notice">
          <ShieldCheck />
          <div>
            <strong>{offline}</strong>
            <p>
              All text and QR recognition runs on this device, even offline after setup. Clearing site
              data also deletes your saved cards.
            </p>
          </div>
        </div>
        <div class="update-info">
          <div class="pair">
            <strong>Cardflow {APP_VERSION}</strong>
            {available ? (
              <button class="link" onClick={() => location.reload()}>
                Reload now
              </button>
            ) : (
              check && (
                <button class="link" onClick={check}>
                  Check for updates
                </button>
              )
            )}
          </div>
          <p role="status" class="small">
            {available ? `Version ${available} is ready. Reload to use it.` : status}
          </p>
        </div>
        <a href="https://github.com/siva-sub/cardflow" target="_blank" rel="noreferrer">
          Cardflow source code · AGPL-3.0
        </a>
        <a href="./licenses.txt" target="_blank" rel="noreferrer">
          Model and software licenses
        </a>
      </div>
    </Dialog>
  )
}

export function Instructions({ install, close }) {
  return (
    <Dialog title={install ? 'Install Cardflow' : 'How to scan'} close={close}>
      {install ? (
        <div class="stack">
          <p>Open Cardflow from your home screen and scan without a connection after setup.</p>
          <div>
            <strong>iPhone or iPad</strong>
            <p>Open in Safari, tap Share, then Add to Home Screen and Add.</p>
          </div>
          <div>
            <strong>Android</strong>
            <p>In Chrome, open the ⋮ menu and tap Add to Home screen or Install app.</p>
          </div>
          <div>
            <strong>Desktop</strong>
            <p>Use the install icon in the address bar of Chrome or Edge, if available.</p>
          </div>
          <div class="notice">
            <Info />
            <p>
              Open the installed app online until it shows Offline ready. On some phones the installed app
              has separate storage, so install before your first batch.
            </p>
          </div>
        </div>
      ) : (
        <Tour close={close} />
      )}
    </Dialog>
  )
}

export function Review({ card, close, showExport, report, addBack }) {
  const [side, selectSide] = useState('front')
  const source = card[side] || card
  const [picking, pick] = useState(false)
  const draft = () => withEdits(card, fields, store.snapshot().settings.region)
  const printed =
    card.back?.identity && !card.front.identity
      ? storedName(card.back.raw)
      : storedName((card.front || card).raw)
  const [crop, setCrop] = useState(false)
  const [fields, setFields] = useState(card.fields),
    [url, setURL] = useState(),
    [confirm, setConfirm] = useState(false)
  useEffect(() => {
    let temp,
      alive = true
    setURL(undefined)
    store.imageFor(sideKey(card.id, side)).then((blob) => {
      if (alive && blob) {
        temp = URL.createObjectURL(blob)
        setURL(temp)
      }
    })
    return () => {
      alive = false
      if (temp) URL.revokeObjectURL(temp)
    }
  }, [card.id, side])
  const save = async (exporting) => {
    const next = draft()
    await store.save(next)
    if (exporting) showExport([next])
    else {
      close()
      report('Contact saved')
    }
  }
  if (picking)
    return (
      <Dialog title="Pick text" close={() => pick(false)}>
        <PickText
          url={url}
          source={source}
          cancel={() => pick(false)}
          apply={(key, text) => {
            setFields({ ...fields, [key]: text })
            pick(false)
          }}
        />
      </Dialog>
    )
  if (crop)
    return (
      <Dialog title="Straighten card" close={close}>
        <Crop card={draft()} side={side} url={url} cancel={() => setCrop(false)} close={close} />
      </Dialog>
    )
  return (
    <Dialog title="Review card" close={close} wide>
      <div class="review">
        <div class="source">
          {card.back && (
            <div class="side-switch" role="group" aria-label="Card side">
              {['front', 'back'].map((s) => (
                <button key={s} aria-pressed={side === s} onClick={() => selectSide(s)}>
                  {s === 'front' ? 'Front' : 'Back'}
                </button>
              ))}
            </div>
          )}
          <a href={url} download={`business-card-${side}.jpg`} title="Download card image">
            <img src={url || source.thumb} alt={`Captured card ${side}`} />
          </a>
          <div class="pair adjust">
            <button class="link" disabled={!url} onClick={() => setCrop(true)}>
              <Scan size={17} />
              Crop & rotate
            </button>
            {source.raw && (
              <button class="link" disabled={!url} onClick={() => pick(true)}>
                Pick text
              </button>
            )}
            {!card.back ? (
              <button class="link" onClick={() => addBack(draft())}>
                + Add back
              </button>
            ) : side === 'back' ? (
              <button class="link red" onClick={() => setConfirm('back')}>
                Remove back
              </button>
            ) : (
              <small>Both sides</small>
            )}
          </div>
          {!!source.correctedDegrees && !source.fixed && (
            <small class="correction">Auto-straightened</small>
          )}
          {source.qr.map((text, i) => (
            <QRSource
              key={`${side}-${i}`}
              text={text}
              index={i}
              count={source.qr.length}
              region={store.snapshot().settings.region}
            />
          ))}
          {source.raw && (
            <details>
              <summary>
                Original OCR text{scriptNames(source.raw) && ` · ${scriptNames(source.raw)}`}
              </summary>
              <pre>{source.raw}</pre>
              {!source.error && (
                <button
                  class="link"
                  onClick={() => {
                    store.retry(draft(), side)
                    close()
                  }}
                >
                  <RefreshCw size={16} />
                  Reread with current settings
                </button>
              )}
            </details>
          )}
          {(source.error || (!source.raw && !source.qr.length)) && (
            <div class="notice">
              <Info />
              <div>
                <p>
                  {source.error
                    ? `${source.error} failed. Reconnect once to reload local resources.`
                    : 'No readable text or QR code found. Check the image or enter details manually.'}
                </p>
                <button
                  class="link"
                  onClick={() => {
                    store.retry(draft(), side)
                    close()
                  }}
                >
                  <RefreshCw size={16} />
                  Retry recognition
                </button>
              </div>
            </div>
          )}
        </div>
        <div class="fields">
          {(card.identity || printed.identity) && (
            <div class="notice">
              <ShieldCheck size={19} />
              <div>
                <strong>Check the printed name</strong>
                <p>This looks like an ID. The scan log and archive can include sensitive details.</p>
                {printed.name && printed.name !== fields.name && (
                  <button
                    class="link printed-name"
                    onClick={() => setFields({ ...fields, name: printed.name })}
                  >
                    Use {printed.name}
                  </button>
                )}
              </div>
            </div>
          )}
          {Object.entries(labels).map(([key, title]) => {
            const value = fields[key] || ''
            const props = {
              name: key,
              value,
              onInput: (e) => setFields({ ...fields, [key]: e.target.value }),
            }
            return (
              <label key={key}>
                {title}
                {['phone', 'email', 'website', 'notes'].includes(key) ? (
                  <textarea
                    {...props}
                    rows={Math.min(5, Math.max(key === 'notes' ? 2 : 1, value.split('\n').length))}
                  />
                ) : (
                  <input {...props} />
                )}
              </label>
            )
          })}
        </div>
      </div>
      <div class="actions sticky">
        {confirm ? (
          <>
            <strong>{confirm === 'back' ? 'Remove back?' : 'Delete this scan?'}</strong>
            <button class="btn" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button
              class="btn danger"
              onClick={async () => {
                if (confirm === 'back') await store.removeBack(draft())
                else await store.remove([card])
                close()
              }}
            >
              Delete
            </button>
          </>
        ) : (
          <>
            <button class="icon red push" aria-label="Delete card" onClick={() => setConfirm(true)}>
              <Trash2 />
            </button>
            <button class="btn" onClick={() => save(true)}>
              <Download />
              Export
            </button>
            <button class="btn primary" onClick={() => save(false)}>
              <Check />
              Save
            </button>
          </>
        )}
      </div>
    </Dialog>
  )
}
