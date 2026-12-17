import { useEffect, useState, useRef } from 'preact/hooks'
import { getCountries, getCountryCallingCode } from 'libphonenumber-js/min'
import {
  X,
  FileJson,
  FileSpreadsheet,
  Contact,
  Check,
  QrCode,
  Trash2,
  RefreshCw,
  Download,
  Copy,
  ChevronRight,
  Info,
  ShieldCheck,
  Scan,
} from 'lucide-preact'
import { Crop } from './Crop.jsx'
import { Tour } from './Tour.jsx'
import { csv, groups, labels, normalize, scriptNames, vCards } from './contacts.js'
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
      onCancel={close}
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

export function Settings({ close, settings, offline }) {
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
              Open the installed app online until it shows Offline ready. On some phones the installed
              app has separate storage, so install before your first batch.
            </p>
          </div>
        </div>
      ) : (
        <Tour close={close} />
      )}
    </Dialog>
  )
}

function readURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
function download(blob, filename) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
const formats = [
  ['vcf', 'text/vcard', Contact, 'Phone contacts', 'vCard · Import into Apple or Google Contacts'],
  [
    'csv',
    'text/csv',
    FileSpreadsheet,
    'Spreadsheet or CRM',
    'CSV · One row per contact, including session and QR data',
  ],
  [
    'json',
    'application/json',
    FileJson,
    'Full scan archive',
    'JSON · Contact fields, source images, OCR and original QR data',
  ],
]
export function Export({ cards, data, close }) {
  const list = groups(cards, data.settings.region)
  const unchecked = list.filter((g) => !g.fields.email && !g.fields.phone).length
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(false)
  async function write(ext, type) {
    setLoading(true)
    setError(false)
    try {
      let output
      if (ext === 'vcf') output = vCards(list)
      else if (ext === 'csv') output = csv(list, data.sessions)
      else {
        const parts = [
          '{"format":"cardflow/1","sessions":',
          JSON.stringify(data.sessions.filter((s) => cards.some((c) => c.sid === s.id))),
          ',"contacts":[',
        ]
        for (const [i, { members, ...contact }] of list.entries()) {
          const sources = []
          for (const { id, thumb, ...card } of members) {
            sources.push({ id, ...card, image: await readURL(await store.imageFor(id)) })
          }
          parts.push(new Blob([i ? ',' : '', JSON.stringify({ ...contact, sources })]))
        }
        parts.push(']}')
        output = new Blob(parts)
      }
      download(
        new Blob([output], { type: type + ';charset=utf-8' }),
        `cardflow-${new Date().toISOString().slice(0, 10)}.${ext}`,
      )
      close()
    } catch {
      setError(true)
      setLoading(false)
    }
  }
  return (
    <Dialog title="Export contacts" close={close}>
      <p>
        {cards.length} {cards.length === 1 ? 'scan' : 'scans'} · {list.length} unique{' '}
        {list.length === 1 ? 'contact' : 'contacts'}. Matching scans are grouped without deleting
        originals.
      </p>
      {unchecked > 0 && <p>{unchecked} without phone or email. Check their details before importing.</p>}
      <div class="choices">
        {formats.map(([ext, type, Icon, title, note]) => (
          <button key={ext} class="choice" disabled={loading} onClick={() => write(ext, type)}>
            <Icon />
            <div>
              <strong>{title}</strong>
              <p>{note}</p>
            </div>
            <ChevronRight />
          </button>
        ))}
      </div>
      {loading && <p role="status">Preparing download…</p>}
      {error && <p role="alert">Could not create the file. Try a smaller batch.</p>}
    </Dialog>
  )
}

export function Review({ card, close, showExport, report }) {
  const [crop, setCrop] = useState(false)
  const [fields, setFields] = useState(card.fields),
    [url, setURL] = useState(),
    [confirm, setConfirm] = useState(false)
  useEffect(() => {
    let temp,
      alive = true
    store.imageFor(card.id).then((blob) => {
      if (alive && blob) {
        temp = URL.createObjectURL(blob)
        setURL(temp)
      }
    })
    return () => {
      alive = false
      if (temp) URL.revokeObjectURL(temp)
    }
  }, [card.id])
  const save = async (exporting) => {
    const next = {
      ...card,
      fields: normalize(fields, store.snapshot().settings.region),
      edited: Date.now(),
    }
    await store.save(next)
    if (exporting) showExport([next])
    else {
      close()
      report('Contact saved')
    }
  }
  if (crop)
    return (
      <Dialog title="Straighten card" close={close}>
        <Crop card={card} url={url} cancel={() => setCrop(false)} close={close} />
      </Dialog>
    )
  return (
    <Dialog title="Review card" close={close} wide>
      <div class="review">
        <div class="source">
          <a href={url} download="business-card.jpg" title="Download card image">
            <img src={url || card.thumb} alt="Captured business card" />
          </a>
          <div class="pair adjust">
            <button class="link" disabled={!url} onClick={() => setCrop(true)}>
              <Scan size={17} />
              Crop & rotate
            </button>
            {!!card.correctedDegrees && !card.fixed && <small>Auto-straightened</small>}
          </div>
          {card.qr.map((text, i) => (
            <details key={i} open={i === 0}>
              <summary>
                <QrCode size={16} /> QR data {card.qr.length > 1 && i + 1}
              </summary>
              <pre>{text}</pre>
              <button
                class="link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(text)
                    report('QR data copied')
                  } catch {
                    report('Select the text to copy it.')
                  }
                }}
              >
                <Copy size={15} />
                Copy data
              </button>
            </details>
          ))}
          {card.raw && (
            <details>
              <summary>
                Original OCR text{scriptNames(card.raw) && ` · ${scriptNames(card.raw)}`}
              </summary>
              <pre>{card.raw}</pre>
              {!card.error && (
                <button
                  class="link"
                  onClick={() => {
                    store.retry(card)
                    close()
                  }}
                >
                  <RefreshCw size={16} />
                  Reread with current settings
                </button>
              )}
            </details>
          )}
          {(card.error || (!card.raw && !card.qr.length)) && (
            <div class="notice">
              <Info />
              <div>
                <p>
                  {card.error
                    ? `${card.error} failed. Reconnect once to reload local resources.`
                    : 'No readable text or QR code found. Check the image or enter details manually.'}
                </p>
                <button
                  class="link"
                  onClick={() => {
                    store.retry(card)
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
            <strong>Delete this scan?</strong>
            <button class="btn" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button
              class="btn danger"
              onClick={async () => {
                await store.remove([card])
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
