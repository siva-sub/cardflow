import { useEffect, useState, useRef } from 'preact/hooks'
import { getCountries, getCountryCallingCode } from 'libphonenumber-js/min'
import {
  X,
  Check,
  Trash2,
  RefreshCw,
  Download,
  Share,
  SquarePlus,
  WifiOff,
  Info,
  ShieldCheck,
  Scan,
} from 'lucide-preact'
import { Crop } from './Crop.jsx'
import { PickText } from './PickText.jsx'
import { QRSource } from './QRSource.jsx'
import { labels, scriptNames, normalize } from './contacts.js'
import { withEdits, sideKey } from './sides.js'
import { storedName } from './printedName.js'
import * as store from './store.js'

export function Dialog({ title, close, children, wide }) {
  const ref = useRef()
  const backdrop = useRef(null)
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
      // A drag ending on the backdrop can synthesize a click on the dialog.
      // Dismiss only a tap that also started on the backdrop.
      onPointerDownCapture={(e) => {
        backdrop.current =
          e.target === ref.current && e.isPrimary && e.button === 0
            ? { x: e.clientX, y: e.clientY }
            : null
      }}
      onPointerCancelCapture={() => {
        backdrop.current = null
      }}
      onClick={(e) => {
        const start = backdrop.current
        backdrop.current = null
        if (start && e.target === ref.current && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8)
          close()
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

export function Settings({ close, settings, updates, installer, showInstall }) {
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
            <option value="auto">Auto · Latin, Chinese, Japanese, Korean</option>
            <option value="latin">Latin only · fastest</option>
            <option value="zh">Chinese + Latin</option>
            <option value="ja">Japanese + Latin</option>
            <option value="ko">Korean + Latin</option>
          </select>
        </label>
        <p class="small">
          Auto checks each line separately. For best results, use horizontal print. Chinese coverage is
          mainly Simplified; Japanese kana and common kanji are supported.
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
        {installer.kind && !available && (
          <button class="btn" onClick={showInstall}>
            {installer.kind === 'apple' ? (
              <>
                <Share /> Add to Home Screen
              </>
            ) : (
              <>
                <Download /> Install Cardflow
              </>
            )}
          </button>
        )}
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

export function InstallCardflow({ installer, close }) {
  const apple = installer.kind === 'apple'
  function later() {
    installer.dismiss()
    close()
  }
  return (
    <Dialog title={apple ? 'Add to Home Screen' : 'Install Cardflow'} close={later}>
      <div class="stack install-sheet">
        <div class="install-intro">
          <img src="./mark.svg" alt="" width="54" height="54" />
          <div>
            <strong>Scan cards offline</strong>
            <p>Open Cardflow directly from your device. Your cards stay on this device.</p>
          </div>
        </div>
        {apple ? (
          <>
            <ol class="install-steps">
              <li>
                <Share />{' '}
                <span>
                  Open Cardflow in Safari and tap <strong>Share</strong>.
                </span>
              </li>
              <li>
                <SquarePlus />{' '}
                <span>
                  Choose <strong>Add to Home Screen</strong>. Scroll down if needed.
                </span>
              </li>
              <li>
                <Check />{' '}
                <span>
                  Keep <strong>Open as Web App</strong> on if shown, then tap <strong>Add</strong>.
                </span>
              </li>
            </ol>
            <p class="small">
              The Home Screen app can have separate storage. Export existing scans first, then open the
              app online once.
            </p>
            <button
              class="btn primary"
              onClick={() => {
                installer.done()
                close()
              }}
            >
              Already added
            </button>
          </>
        ) : (
          <>
            <div class="instruction">
              <WifiOff />
              <div>
                <strong>No connection needed after setup</strong>
                <p>Open the app online once and wait for “Offline ready”.</p>
              </div>
            </div>
            <div class="instruction">
              <ShieldCheck />
              <div>
                <strong>Private by default</strong>
                <p>Scans and exports run locally, without an account.</p>
              </div>
            </div>
            <button
              class="btn primary"
              onClick={() => {
                installer.install()
                close()
              }}
            >
              <Download /> Install Cardflow
            </button>
          </>
        )}
        <button class="link" onClick={later}>
          Not now
        </button>
      </div>
    </Dialog>
  )
}

export function Review({ card, close, showExport, report, addBack, saveLabel = 'Save', onSaved }) {
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [side, selectSide] = useState('front')
  const source = card[side] || card
  const [picking, pick] = useState(false)
  // "Not the same" exclusions live on the card; keep a local copy so the undo
  // below and a later Save agree on the current list.
  const [exclude, setExclude] = useState(() => (Array.isArray(card.matchExclude) ? card.matchExclude : []))
  const [allowing, setAllowing] = useState(false)
  // A visual duplicate hint can be dismissed here; keep a local copy so a
  // later Save agrees with the stored card, like the matching exclusions.
  const [copy, setCopy] = useState(() =>
    card.duplicateOf && card.duplicateState ? { of: card.duplicateOf, state: card.duplicateState } : null,
  )
  const [detaching, setDetaching] = useState(false)
  const hadCopy = !!card.duplicateOf
  const withCopy = (next) => {
    if (copy?.of)
      return {
        ...next,
        duplicateOf: copy.of,
        duplicateState: copy.state,
        ...(card.duplicateScore != null ? { duplicateScore: card.duplicateScore } : {}),
      }
    if (!next.duplicateOf && !next.duplicateState && !next.duplicateScore && !(hadCopy && !next.duplicateReviewed)) return next
    const { duplicateOf: _o, duplicateScore: _s, duplicateState: _t, ...rest } = next
    return hadCopy && !rest.duplicateReviewed ? { ...rest, duplicateReviewed: true } : rest
  }
  const withExclude = (next) => {
    if (exclude.length) return { ...next, matchExclude: exclude }
    if (!next.matchExclude?.length) return next
    const { matchExclude: _removed, ...rest } = next
    return rest
  }
  const draft = () => withCopy(withExclude(withEdits(card, fields, store.snapshot().settings.region)))
  async function allowMatching() {
    if (allowing) return
    setAllowing(true)
    try {
      await store.allowMatching(card.id)
      setExclude([])
      report?.('Matching allowed again')
    } catch {
      report?.('Could not update matching. Try again.')
    } finally {
      setAllowing(false)
    }
  }
  async function keepSeparate() {
    if (detaching) return
    setDetaching(true)
    try {
      await store.detachDuplicate(card.id)
      setCopy(null)
      report?.('Kept as a separate scan')
    } catch {
      report?.('Could not update this scan. Try again.')
    } finally {
      setDetaching(false)
    }
  }
  const printed =
    card.back?.identity && !card.front.identity
      ? storedName(card.back.raw)
      : storedName((card.front || card).raw)
  const original = copy?.of ? store.snapshot().cards.find((c) => c.id === copy.of) : null
  const originalName = original
    ? original.fields?.name || storedName(original.raw || '').name || ''
    : ''
  const [crop, setCrop] = useState(false)
  const [redo, setRedo] = useState(null)
  const [redoing, setRedoing] = useState(false)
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
    if (saving) return
    setSaving(true)
    setSaveError(false)
    const next = !exporting && card.queue === 'review' ? { ...draft(), queue: 'correct' } : draft()
    try {
      await store.save(next)
    } catch {
      setSaving(false)
      setSaveError(true)
      return
    }
    if (exporting) showExport([next])
    else if (onSaved) onSaved()
    else {
      close()
      report('Contact saved')
    }
  }
  function manualKeys() {
    const region = store.snapshot().settings.region
    const baseline = normalize(card.fields || {}, region)
    const current = normalize(fields || {}, region)
    const saved = card.manualKeys || (card.edited ? Object.keys(labels).filter((k) => baseline[k]) : [])
    const changed = Object.keys(labels).filter((k) => (current[k] || '') !== (baseline[k] || ''))
    return [...new Set([...saved, ...changed])]
  }
  async function runRedo(mode) {
    if (redoing) return
    setRedoing(true)
    try {
      let payload
      if (mode === 'replace') {
        // Base the replace on the saved card (not the draft) and clear manual
        // markers so the fresh read wins; keep matching/duplicate changes made
        // in this dialog and the unselected side's saved fields.
        const { edited: _edited, manualKeys: _manualKeys, ...base } = card
        payload = withCopy(withExclude(base))
      } else {
        payload = draft()
      }
      await store.retry(payload, side)
      report?.('Reading card again…')
      close()
    } catch {
      setRedoing(false)
      setRedo(null)
      report?.('Could not start reading. Try again.')
    }
  }
  function requestRedo() {
    const count = manualKeys().length
    if (count) {
      setRedo({ count })
      return
    }
    runRedo('keep')
  }
  if (redo)
    return (
      <Dialog title="Redo OCR?" close={() => !redoing && setRedo(null)}>
        <p>
          {redo.count} manually edited field{redo.count === 1 ? ' was' : 's were'} changed. Keep
          those edits and refresh the rest, or replace all fields with the fresh OCR result.
        </p>
        <div class="actions wrap">
          <button class="btn" disabled={redoing} onClick={() => setRedo(null)}>
            Cancel
          </button>
          <button class="btn primary" disabled={redoing} onClick={() => runRedo('keep')}>
            Keep edits
          </button>
          <button class="btn" disabled={redoing} onClick={() => runRedo('replace')}>
            Replace all fields
          </button>
        </div>
      </Dialog>
    )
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
    <Dialog title="Review card" close={() => !saving && close()} wide>
      {card.queue === 'review' && <div class="review-queue-note">Saving moves this card to Correct.</div>}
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
            <button class="link redo-ocr" onClick={requestRedo}>
              <RefreshCw size={17} />
              Redo OCR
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
          {source.predictedSide && (
            <small class="correction">Likely {source.predictedSide} side</small>
          )}
          {source.qr.map((text, i) => (
            <QRSource
              key={`${side}-${i}`}
              text={text}
              index={i}
              count={source.qr.length}
              collapsed={!!onSaved}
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
                <button class="link" onClick={requestRedo}>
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
                <button class="link" onClick={requestRedo}>
                  <RefreshCw size={16} />
                  Retry recognition
                </button>
              </div>
            </div>
          )}
        </div>
        <div class="fields">
          {copy?.of && (
            <div class="notice match-note copy-note">
              <Info />
              <div>
                <strong>{copy.state === 'high' ? 'Duplicate scan' : 'Possible duplicate'}</strong>
                <p>
                  {originalName
                    ? copy.state === 'high'
                      ? `This scan shows the same card side as ${originalName}. Both scans are kept.`
                      : `This scan may show the same card side as ${originalName}. Both scans are kept.`
                    : copy.state === 'high'
                      ? 'This scan shows the same card side as an earlier scan. Both scans are kept.'
                      : 'This scan may show the same card side as an earlier scan. Both scans are kept.'}
                </p>
                <button class="link" disabled={detaching} onClick={keepSeparate}>
                  {detaching ? 'Updating…' : 'Keep as separate scan'}
                </button>
              </div>
            </div>
          )}
          {exclude.length > 0 && (
            <div class="notice match-note">
              <Info />
              <div>
                <strong>Kept separate from matching scans</strong>
                <p>This scan will not be grouped with the scans you marked as not the same.</p>
                <button class="link" disabled={allowing} onClick={allowMatching}>
                  {allowing ? 'Updating…' : 'Allow matching again'}
                </button>
              </div>
            </div>
          )}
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
      {saveError && <p role="alert">Could not save. Check your device storage and try again.</p>}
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
            {!onSaved && (
              <>
                <button class="icon red push" aria-label="Delete card" onClick={() => setConfirm(true)}>
                  <Trash2 />
                </button>
                <button class="btn" disabled={saving} onClick={() => save(true)}>
                  <Download />
                  Export
                </button>
              </>
            )}
            {onSaved && (
              <button class="btn" disabled={saving} onClick={close}>
                Cancel
              </button>
            )}
            <button class="btn primary" disabled={saving} onClick={() => save(false)}>
              <Check />
              {saving ? 'Saving…' : saveLabel}
            </button>
          </>
        )}
      </div>
    </Dialog>
  )
}
