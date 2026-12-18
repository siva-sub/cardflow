import { useEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  ChevronRight,
  FileDown,
  FlipHorizontal2,
  Inbox,
  Layers,
  Pencil,
  RotateCcw,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-preact'
import { Dialog, Review } from './Dialogs.jsx'
import { labels, qrKind } from './contacts.js'
import { imageFor, sortCard } from './store.js'
import { sideKey } from './sides.js'
import './sort.css'

const needsReview = 'review'
const correct = 'correct'
const name = ({ fields: f }) => f.name || f.company || f.email || f.phone || 'Untitled card'
const subtitle = ({ fields: f }) => [f.title, f.name && f.company].filter(Boolean).join(' · ')

export function SortActions({ cards, open, session }) {
  const active = cards.filter((c) => !c.pending)
  const todo = active.filter((c) => !c.queue).length
  const count = active.filter((c) => c.queue === needsReview).length
  if (!cards.length) return null
  return (
    <div class="sort-links">
      <button
        aria-label="Check cards"
        disabled={!active.length}
        onClick={() => open({ sort: session.id, view: todo ? 'sort' : count ? needsReview : correct })}
      >
        <Layers size={17} />
        Check cards {todo > 0 && <span>{todo}</span>}
      </button>
      {count > 0 && (
        <button aria-label="Review queue" onClick={() => open({ sort: session.id, view: needsReview })}>
          <Inbox size={17} />
          Review <span>{count}</span>
        </button>
      )}
    </div>
  )
}

function Comparison({ card }) {
  const f = card.fields
  return (
    <div class="swipe-details" aria-live="polite">
      <h3 class={!f.name ? 'absent' : ''}>{f.name || 'Name not found'}</h3>
      {subtitle(card) && <p>{subtitle(card)}</p>}
      {!f.name && f.company && <p>{f.company}</p>}
      <dl>
        {['email', 'phone', 'website', 'address', 'notes'].map((k) => {
          const value = f[k]
          if (!value && k !== 'email' && k !== 'phone') return null
          return (
            <div key={k}>
              <dt>{labels[k]}</dt>
              <dd class={value ? '' : 'absent'}>{value || 'Not found'}</dd>
            </div>
          )
        })}
      </dl>
      {!!card.qr.length && (
        <details>
          <summary>{card.qr.map(qrKind).join(' · ')} · Show QR data</summary>
          <pre>{card.qr.join('\n')}</pre>
        </details>
      )}
    </div>
  )
}

const pose = (x) => `translate3d(${x}px,0,0) rotate(${Math.max(-13, Math.min(13, x / 24))}deg)`

function SwipeCard({ card, busy, decide }) {
  const [back, flip] = useState(false),
    [large, zoom] = useState(false)
  const [photo, setPhoto] = useState()
  const [dx, move] = useState(0)
  const [leaving, setLeaving] = useState(null)
  const suppressTap = useRef(false)
  const drag = useRef(null)
  const element = useRef()
  useEffect(() => {
    const dialog = element.current.closest('dialog')
    if (dialog) dialog.scrollTop = 0
    element.current.focus({ preventScroll: true })
  }, [])
  const key = sideKey(card.id, back ? 'back' : 'front')
  useEffect(() => {
    let alive = true,
      url
    imageFor(key)
      .then((blob) => {
        if (blob && alive) {
          url = URL.createObjectURL(blob)
          setPhoto({ key, url })
        }
      })
      .catch(() => {}) // The saved thumbnail is still usable.
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [key])
  function choose(queue, offset = 0) {
    if (busy || leaving) return
    drag.current = null
    const el = element.current
    const direction = queue === correct ? 1 : -1
    // A quick flick may finish before the last pointermove was painted.
    // Continue from the release point rather than jumping back to the centre.
    move(offset)
    setLeaving(queue)
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const end = direction * Math.max(el.clientWidth * 1.22, Math.abs(offset) + 80)
    const exit = reduced
      ? null
      : el.animate?.(
          [
            { transform: pose(offset), opacity: 1 },
            { transform: pose(end), opacity: 0.15 },
          ],
          { duration: 240, easing: 'cubic-bezier(.28,.05,.5,1)', fill: 'forwards' },
        )
    decide(card, queue, exit).finally(() => {
      exit?.cancel()
      setLeaving(null)
      move(0)
    })
  }
  function start(e) {
    if (busy || leaving || !e.isPrimary || e.button !== 0) return
    suppressTap.current = false
    if (large) return
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
    // Keep taps on the actual control. Capture through release even outside the sheet.
    const capture = e.target.closest('button, summary') || e.currentTarget
    capture.setPointerCapture(e.pointerId)
  }
  function delta(e) {
    if (!drag.current || drag.current.id !== e.pointerId) return 0
    const x = e.clientX - drag.current.x,
      y = e.clientY - drag.current.y
    return Math.abs(x) > Math.abs(y) * 1.2 ? x : 0
  }
  function end(e) {
    if (drag.current?.id !== e.pointerId) return
    const x = delta(e)
    drag.current = null
    if (Math.abs(x) > 8) suppressTap.current = true
    if (e.type === 'pointerup' && Math.abs(x) >= Math.min(94, e.currentTarget.clientWidth * 0.24))
      choose(x > 0 ? correct : needsReview, x)
    else move(0)
  }
  const decision = leaving || (Math.abs(dx) > 14 ? (dx > 0 ? correct : needsReview) : null)
  const src = photo?.key === key ? photo.url : back ? card.back.thumb : card.thumb
  return (
    <div
      class="check-body"
      onKeyDown={(e) => {
        if (large || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          choose(e.key === 'ArrowRight' ? correct : needsReview)
        }
      }}
    >
      <div class="deck-stage" data-direction={decision}>
        {decision && (
          <div class="swipe-result" aria-hidden="true">
            {decision === correct ? <CircleCheck /> : <Inbox />}
            {decision === correct ? 'Correct' : 'Review'}
          </div>
        )}
        <div
          class="swipe-card"
          ref={element}
          data-swipe-card=""
          data-id={card.id}
          role="group"
          aria-label={name(card)}
          tabIndex={0}
          onClickCapture={(e) => {
            if (suppressTap.current && e.detail !== 0) {
              e.preventDefault()
              e.stopPropagation()
            }
          }}
          onPointerDown={start}
          onPointerMove={(e) => {
            if (drag.current?.id !== e.pointerId) return
            const x = delta(e)
            if (Math.abs(x) > 8) suppressTap.current = true
            move(x)
          }}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
          style={{
            transform: pose(dx),
            transition: dx ? 'none' : undefined,
          }}
        >
          <div class="check-image">
            <div class={large ? 'zoom-area enlarged' : 'zoom-area'}>
              <img draggable={false} alt={back ? 'Back of card' : 'Front of card'} src={src} />
            </div>
            <div class="check-tools">
              {card.back && (
                <button
                  class="deck-flip"
                  onClick={() => {
                    flip(!back)
                    zoom(false)
                  }}
                >
                  <FlipHorizontal2 size={16} />
                  Show {back ? 'front' : 'back'}
                </button>
              )}
              <button aria-label={large ? 'Zoom out' : 'Zoom in'} onClick={() => zoom(!large)}>
                {large ? <ZoomOut size={17} /> : <ZoomIn size={17} />}
              </button>
            </div>
          </div>
          <Comparison card={card} />
          {decision && (
            <strong class={decision === correct ? 'swipe-stamp yes' : 'swipe-stamp'} aria-hidden="true">
              {decision === correct ? 'Correct' : 'Review'}
            </strong>
          )}
        </div>
      </div>
      <div class="check-footer">
        <div class="swipe-actions">
          <button
            aria-label="Needs review"
            disabled={busy}
            class="btn needs-review"
            onClick={() => choose(needsReview)}
          >
            <ArrowLeft />
            Review
          </button>
          <button
            aria-label="Mark correct"
            disabled={busy}
            class="btn is-correct"
            onClick={() => choose(correct)}
          >
            Correct
            <ArrowRight />
          </button>
        </div>
        <p class="sort-hint">
          {large
            ? 'Pan the photo, then zoom out to swipe.'
            : 'Swipe left to edit later, right if everything matches.'}
        </p>
      </div>
    </div>
  )
}

export function SortCards({ cards, initial, close, report, showExport, addBack }) {
  const [tab, setTab] = useState(initial)
  const [editing, edit] = useState(null)
  const [history, record] = useState([])
  const [error, fail] = useState(false)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const ready = cards.filter((c) => !c.pending)
  const todo = ready.filter((c) => !c.queue)
  const review = ready.filter((c) => c.queue === needsReview)
  const accepted = ready.filter((c) => c.queue === correct)
  const pending = cards.length - ready.length
  const list = tab === needsReview ? review : accepted
  // Recognition can finish while a swipe is in progress. Keep the same scan
  // on top until the user decides, even when a newer scan becomes available.
  const top = useRef(null)
  const current = todo.find((c) => c.id === top.current) || todo[0]
  top.current = current?.id
  const last = history.at(-1)
  const undo = last && ready.find((c) => c.id === last.id && c.queue === last.queue)
  async function move(card, queue, animation) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    fail(false)
    try {
      // A cancelled visual effect must not discard a completed decision.
      if (animation?.finished) await animation.finished.catch(() => {})
      await sortCard(card, queue)
      if (!queue) {
        top.current = card.id
        record(history.slice(0, -1))
      } else if (!card.queue) record([...history, { id: card.id, queue }])
      else record(history.filter((h) => h.id !== card.id))
    } catch {
      fail(true)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function start(card) {
    record([])
    setTab(needsReview)
    edit(card)
  }
  if (editing) {
    const rest = review.filter((c) => c.id !== editing.id)
    return (
      <Review
        key={editing.id}
        card={editing}
        close={() => edit(null)}
        report={report}
        showExport={showExport}
        addBack={addBack}
        saveLabel={rest.length ? 'Save & next' : 'Save & finish'}
        onSaved={() => edit(rest[0] || null)}
      />
    )
  }
  return (
    <Dialog
      title="Check cards"
      close={() => {
        if (!lock.current) close()
      }}
    >
      <div class="sort-tabs" role="group" aria-label="Session cards">
        {[
          ['sort', 'To check', todo.length],
          [needsReview, 'Review', review.length],
          [correct, 'Correct', accepted.length],
        ].map(([id, label, count]) => (
          <button
            key={id}
            disabled={busy}
            aria-label={label}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            {label} <span>{count}</span>
          </button>
        ))}
      </div>
      {error && <p role="alert">Could not move this card. Check storage and try again.</p>}
      {tab === 'sort' ? (
        <>
          <div class="sort-progress">
            <span role="status">
              {pending ? `${pending} reading · ` : ''}
              {current
                ? `Check ${ready.length - todo.length + 1} of ${ready.length}`
                : `${accepted.length} correct · ${review.length} to review`}
            </span>
            <button class="link" disabled={!undo || busy} onClick={() => move(undo, null)}>
              <Undo2 size={15} />
              Undo
            </button>
          </div>
          {current ? (
            <SwipeCard key={current.id} card={current} busy={busy} decide={move} />
          ) : (
            <div class="sort-empty">
              <CircleCheck />
              <h3>{pending ? 'Reading more cards…' : review.length ? 'All checked' : 'All correct'}</h3>
              <p>
                {review.length
                  ? `${review.length} ${review.length === 1 ? 'card needs' : 'cards need'} a closer look.`
                  : 'No cards are waiting for review.'}
              </p>
              {review.length > 0 ? (
                <button class="btn primary" onClick={() => start(review[0])}>
                  <Pencil />
                  Start review
                </button>
              ) : (
                <button class="btn" onClick={close}>
                  Done
                </button>
              )}
            </div>
          )}
        </>
      ) : list.length ? (
        <>
          <p class="queue-hint">
            {tab === needsReview
              ? 'Tap a card to edit. Saving moves it to Correct.'
              : 'Tap a card to send it back to Review.'}
          </p>
          {tab === correct && (
            <button class="btn export-correct" onClick={() => showExport(accepted)}>
              <FileDown />
              Export correct cards
            </button>
          )}
          {list.map((c) => (
            <div class="queue-row" key={c.id}>
              <button
                class="queue-edit"
                disabled={busy}
                onClick={() => (tab === needsReview ? start(c) : move(c, needsReview))}
                aria-label={tab === needsReview ? `Edit ${name(c)}` : 'Move to review'}
              >
                <img src={c.thumb} alt="" />
                <span>
                  <strong>{name(c)}</strong>
                  <small>
                    {tab === needsReview
                      ? subtitle(c) || c.fields.email || 'Edit details'
                      : 'Move to review'}
                  </small>
                </span>
                {tab === needsReview ? <ChevronRight size={17} /> : <RotateCcw size={18} />}
              </button>
            </div>
          ))}
        </>
      ) : (
        <div class="sort-empty">
          <Inbox />
          <h3>{tab === needsReview ? 'Review complete' : 'No confirmed cards yet'}</h3>
          <p>
            {tab === needsReview
              ? 'Nothing is waiting for an edit.'
              : 'Swipe right on a card when all the details match.'}
          </p>
          {current ? (
            <button class="btn primary" onClick={() => setTab('sort')}>
              Continue checking
            </button>
          ) : (
            <button class="btn" onClick={close}>
              Done
            </button>
          )}
        </div>
      )}
    </Dialog>
  )
}
