import { render } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  ScanLine,
  History,
  UsersRound,
  Download,
  Settings as Cog,
  ArrowLeft,
  Layers,
  ChevronRight,
  Pencil,
  Plus,
  ShieldCheck,
  Lightbulb,
  LoaderCircle,
  Search,
  QrCode,
  FileDown,
  CopyCheck,
  FlipHorizontal2,
  TriangleAlert,
  Trash2,
  Image as Picture,
  Check,
} from 'lucide-preact'
import { CameraView } from './Camera.jsx'
import { PairScan } from './PairScan.jsx'
import { Dialog, InstallCardflow, Review, SessionName, Settings } from './Dialogs.jsx'
import { Tour } from './Tour.jsx'
import { SortActions, SortCards } from './SortCards.jsx'
import { useInstall } from './install.js'
import { Export } from './Exports.jsx'
import { useUpdates } from './updates.js'
import { EmptyArt } from './Artwork.jsx'
import { groups, qrKind } from './contacts.js'
import { groupReasonChips, memberReasonChips } from './match-ui.js'
import * as store from './store.js'
import './app.css'

const tabs = [
  ['Scanner', ScanLine],
  ['Sessions', History],
  ['Contacts', UsersRound],
]
const titleOf = (fields) =>
  fields.name || fields.company || fields.email || fields.phone || fields.website || 'Untitled card'
const subtitle = (f) =>
  [f.title, f.name && f.company].filter(Boolean).join(' · ') ||
  f.email ||
  f.phone ||
  f.website ||
  'Review details'
const when = (time) => new Date(time).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })
const plural = (n) => `${n} ${n === 1 ? 'card' : 'cards'}`

function SelectBox({ checked }) {
  return (
    <span class={`select-box${checked ? ' on' : ''}`} aria-hidden="true">
      {checked && <Check size={14} />}
    </span>
  )
}

function BulkBar({ count, total, onAll, onClear, onDelete, onDone }) {
  return (
    <div class="bulk-bar" role="toolbar" aria-label="Selection actions">
      <span class="bulk-count" role="status">
        {count} selected
      </span>
      <button class="btn small" disabled={!total || count === total} onClick={onAll}>
        Select all
      </button>
      <button class="btn small" disabled={!count} onClick={onClear}>
        Clear
      </button>
      <button class="btn small danger" disabled={!count} onClick={onDelete}>
        <Trash2 size={15} />
        Delete
      </button>
      <button class="btn small" onClick={onDone}>
        Done
      </button>
    </div>
  )
}

function DeleteSelected({ kind, count, scans, busy, error, close, confirm }) {
  const contacts = kind === 'contacts'
  const noun = contacts ? 'contact' : 'scan'
  const title = `Delete ${count} selected ${noun}${count === 1 ? '' : 's'}?`
  return (
    <Dialog title={title} close={close}>
      <p>
        {contacts
          ? `This permanently deletes ${plural(scans)} across ${count} selected contact${count === 1 ? '' : 's'}, including photos and edits, from this device. This cannot be undone.`
          : `This permanently deletes ${plural(scans)}, including photos and edits, from this device. This cannot be undone.`}
      </p>
      {error && <p role="alert">{error}</p>}
      <div class="actions">
        <button class="btn" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button class="btn danger" disabled={busy} onClick={confirm}>
          {busy ? 'Deleting…' : `Delete ${count} ${noun}${count === 1 ? '' : 's'}`}
        </button>
      </div>
    </Dialog>
  )
}

function CardRow({ card, open, duplicate, selecting = false, selected = false, onToggle }) {
  const contactQR = card.qr.map(qrKind).find((kind) => kind === 'vCard' || kind === 'MECARD')
  const needsReview = card.error || (!card.fields.email && !card.fields.phone && !card.qr.length)
  const name = card.pending ? 'scan (reading)' : titleOf(card.fields)
  const content = (
    <>
      {selecting && <SelectBox checked={selected} />}
      <img alt="" src={card.thumb} />
      <div>
        <strong>{card.pending ? 'Reading card…' : titleOf(card.fields)}</strong>
        <span>
          {card.pending
            ? 'Processing on device'
            : card.queue === 'review'
              ? 'Needs review'
              : card.queue === 'correct'
                ? 'Correct · ' + (card.fields.company || card.fields.email || 'Checked')
                : needsReview
                  ? 'Check details'
                  : subtitle(card.fields)}
        </span>
      </div>
      {card.pending ? (
        <LoaderCircle class="spin" />
      ) : (
        <>
          {card.duplicateOf && card.duplicateState && (
            <small
              class={`tag copy${card.duplicateState === 'high' ? '' : ' possible'}`}
              title="Visual match with an earlier scan"
            >
              {card.duplicateState === 'high' ? 'Duplicate' : 'Possible duplicate'}
            </small>
          )}
          {duplicate && <small class="tag">Match</small>}
          {!card.back && card.predictedSide === 'back' && <small class="tag">Back?</small>}
          {card.back && <FlipHorizontal2 class="qr" size={17} aria-label="Both sides" />}
          {!!card.qr.length && (
            <QrCode
              class="qr"
              aria-label={contactQR ? `QR contact: ${contactQR}` : 'QR data'}
              size={17}
            />
          )}
          {needsReview && <TriangleAlert class="warning" size={17} />}
          {!selecting && <ChevronRight size={17} />}
        </>
      )}
    </>
  )
  if (selecting)
    return (
      <button
        type="button"
        class={`row card-row selectable${selected ? ' selected' : ''}`}
        aria-pressed={selected}
        aria-label={`${selected ? 'Deselect' : 'Select'} ${name}`}
        onClick={() => onToggle(card.id)}
      >
        {content}
      </button>
    )
  return (
    <button class="row card-row" disabled={card.pending} onClick={() => open({ card })}>
      {content}
    </button>
  )
}

function MatchChips({ chips, small = false }) {
  return chips.map((chip) => (
    <span
      key={chip.text}
      class={`match-chip${small ? ' small' : ''}${chip.weak ? ' weak' : ''}`}
      title={chip.title || undefined}
    >
      {chip.text}
    </span>
  ))
}

// Matching scans: why the scans matched, and a way to split a wrong match.
// The group is re-derived from live contacts by its anchor card so an exclusion
// updates the dialog immediately.
function MatchingScans({ group, contacts, sessions, open, close, report }) {
  const anchorId = group.members[0]?.id
  const live = contacts.find((g) => g.members.some((m) => m.id === anchorId))
  const current = live || group
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const separated = group.members.filter((m) => !current.members.some((c) => c.id === m.id)).length
  const chips = groupReasonChips(current.evidence, current.reasons)
  const anchor = current.members[0]
  async function notSame(member) {
    if (busy) return
    setBusy(member.id)
    setError('')
    try {
      await store.excludeMatches(
        member.id,
        current.members.filter((c) => c.id !== member.id).map((c) => c.id),
      )
      report?.('Marked as a separate contact')
    } catch {
      setError('Could not update matching. Check device storage and try again.')
    }
    setBusy('')
  }
  if (current.members.length < 2) {
    return (
      <Dialog title="Matching scans" close={close}>
        <p>These scans are now separate contacts.</p>
        {separated > 0 && <p class="match-note">Each scan is now its own contact in Contacts.</p>}
        {error && <p role="alert">{error}</p>}
        <div class="actions">
          <button class="btn primary" onClick={close}>
            Close
          </button>
        </div>
      </Dialog>
    )
  }
  return (
    <Dialog title="Matching scans" close={close}>
      <p>These scans export as one contact. Edit a source to correct a match.</p>
      {chips.length > 0 && (
        <div class="match-reasons" role="group" aria-label="Match reasons">
          <MatchChips chips={chips} />
        </div>
      )}
      {chips.some((c) => c.weak) && (
        <p class="match-hint">Labels marked review use shared or similar details. Check the scans before exporting.</p>
      )}
      <div class="choices match-list">
        {current.members.map((c) => {
          const isAnchor = c.id === anchor?.id
          const memberChips = isAnchor
            ? []
            : memberReasonChips(
                current.evidence,
                c.id,
                current.members.map((m) => m.id),
              )
          return (
            <div key={c.id} class="match-item">
              <small class="match-session">{sessions.find((s) => s.id === c.sid)?.name || 'Scan'}</small>
              <CardRow card={c} open={open} />
              {!isAnchor && (
                <div class="match-meta">
                  {memberChips.length > 0 && <MatchChips chips={memberChips} small />}
                  <button
                    class="link match-action"
                    disabled={busy === c.id}
                    aria-label={`Not the same: ${titleOf(c.fields)}`}
                    onClick={() => notSame(c)}
                  >
                    {busy === c.id ? 'Separating…' : 'Not the same'}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {separated > 0 && (
        <p class="match-note">
          {separated === 1
            ? '1 scan was separated into its own contact.'
            : `${separated} scans were separated into their own contacts.`}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div class="actions">
        <ExportButton cards={current.members} open={open} text="Export contact" />
      </div>
    </Dialog>
  )
}

function ExportButton({ cards, open, text = 'Export', importing }) {
  const pending = cards.filter((c) => c.pending).length
  return (
    <button
      class="btn primary"
      disabled={!cards.length || !!pending || !!importing}
      onClick={() => open({ export: cards })}
    >
      {pending ? (
        <>
          <LoaderCircle class="spin" />
          Reading {pending}…
        </>
      ) : (
        <>
          <FileDown />
          {text}
        </>
      )}
    </button>
  )
}

function CurrentSession({ current, cards, open, matches, report, importing }) {
  const [busy, setBusy] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState(() => new Set())
  const [confirm, setConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const selectedIds = new Set(cards.filter((c) => picked.has(c.id)).map((c) => c.id))
  const pickedCards = cards.filter((c) => selectedIds.has(c.id))
  useEffect(() => {
    setPicked((prev) => {
      const next = new Set([...prev].filter((id) => cards.some((c) => c.id === id)))
      return next.size === prev.size ? prev : next
    })
  }, [cards])
  // A new session always starts with a clean selection.
  useEffect(() => {
    setSelecting(false)
    setPicked(new Set())
    setConfirm(false)
    setDeleteError('')
  }, [current.id])
  useEffect(() => {
    if (selecting && !cards.length) {
      setSelecting(false)
      setPicked(new Set())
    }
  }, [cards.length, selecting])
  const startSelecting = () => {
    setPicked(new Set())
    setDeleteError('')
    setSelecting(true)
  }
  const stopSelecting = () => {
    setSelecting(false)
    setPicked(new Set())
    setConfirm(false)
    setDeleteError('')
  }
  const toggle = (id) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  async function deletePicked() {
    if (deleting || !pickedCards.length) return
    setDeleting(true)
    setDeleteError('')
    try {
      const count = pickedCards.length
      await store.remove(pickedCards)
      setPicked(new Set())
      setSelecting(false)
      setConfirm(false)
      report(`Deleted ${plural(count)}`)
    } catch {
      setDeleteError('Could not delete. Check device storage and try again.')
    } finally {
      setDeleting(false)
    }
  }
  async function sample() {
    setBusy(true)
    try {
      const res = await fetch('./sample.png')
      if (!res.ok) throw new Error()
      await store.importFiles([await res.blob()])
    } catch {
      report('Could not open the sample. Try again when online.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <aside class="panel current">
        <div class="panel-title">
          <Layers class="blue" size={21} />
          <h2>Current session</h2>
          <span class="badge">{cards.length}</span>
          <button
            class="icon end"
            title="Rename session"
            aria-label="Rename session"
            onClick={() => open({ rename: current })}
          >
            <Pencil size={17} />
          </button>
        </div>
        {(cards.length > 0 || current.custom) && (
          <div class="session-sub">
            <button class="caption" onClick={() => open({ rename: current })}>
              {current.name}
            </button>
            {cards.length > 0 && !selecting && (
              <button class="link select-entry" onClick={startSelecting}>
                Select
              </button>
            )}
          </div>
        )}
        {selecting && (
          <BulkBar
            count={selectedIds.size}
            total={cards.length}
            onAll={() => setPicked(new Set(cards.map((c) => c.id)))}
            onClear={() => setPicked(new Set())}
            onDelete={() => {
              setDeleteError('')
              setConfirm(true)
            }}
            onDone={stopSelecting}
          />
        )}
        {!selecting && <SortActions cards={cards} open={open} session={current} />}
        {cards.length ? (
          <div class="session-list">
            {cards.map((c) => (
              <CardRow
                key={c.id}
                card={c}
                open={open}
                duplicate={matches.has(c.id)}
                selecting={selecting}
                selected={selectedIds.has(c.id)}
                onToggle={toggle}
              />
            ))}
          </div>
        ) : (
          <div class="empty">
            <EmptyArt />
            <h3>No cards yet</h3>
            <p>
              Scanned cards will appear here
              <br />
              for review and export.
            </p>
            <button class="link sample" disabled={busy || !!importing} onClick={sample}>
              <Picture size={17} /> Try a sample card
            </button>
          </div>
        )}
        <div class="panel-actions">
          <button class="btn" disabled={!!importing} onClick={() => open({ create: true })}>
            <Plus />
            New session
          </button>
          <ExportButton cards={cards} open={open} importing={importing} />
        </div>
      </aside>
      {confirm && (
        <DeleteSelected
          kind="scans"
          count={selectedIds.size}
          scans={selectedIds.size}
          busy={deleting}
          error={deleteError}
          close={() => !deleting && setConfirm(false)}
          confirm={deletePicked}
        />
      )}
    </>
  )
}

function Library({ cards, sessions, contacts, scope, open, navigate, matches, report }) {
  const [search, setSearch] = useState('')
  const [id, select] = useState(null)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState(() => new Set())
  const [confirm, setConfirm] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const selected = sessions.find((s) => s.id === id)
  const isContacts = scope === 'Contacts'
  const batch = selected ? cards.filter((c) => c.sid === id) : cards
  const q = search.toLowerCase().trim()
  const hits = contacts.filter((g) =>
    [...Object.values(g.fields), ...g.qr].join(' ').toLowerCase().includes(q),
  )
  const exporting = isContacts ? hits.flatMap((g) => g.members) : batch
  const find = (c) => sessions.find((s) => s.id === c.sid)?.name
  const contactKeys = hits.map((g) => g.members[0].id)
  const pickedScans = selected ? batch.filter((c) => picked.has(c.id)) : []
  const pickedContacts = isContacts ? hits.filter((g) => picked.has(g.members[0].id)) : []
  const deleteCards = isContacts ? pickedContacts.flatMap((g) => g.members) : pickedScans
  const selectedCount = isContacts ? pickedContacts.length : pickedScans.length
  const total = isContacts ? hits.length : batch.length
  // Leaving a session or switching between Sessions and Contacts starts clean.
  useEffect(() => {
    setSelecting(false)
    setPicked(new Set())
    setConfirm(null)
    setDeleteError('')
  }, [id, scope])
  useEffect(() => {
    if (selecting && !total) {
      setSelecting(false)
      setPicked(new Set())
    }
  }, [selecting, total])
  const startSelecting = () => {
    setPicked(new Set())
    setDeleteError('')
    setSelecting(true)
  }
  const stopSelecting = () => {
    setSelecting(false)
    setPicked(new Set())
    setConfirm(null)
    setDeleteError('')
  }
  const toggle = (key) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const clearPicked = () => setPicked(new Set())
  const selectAll = () => setPicked(new Set(isContacts ? contactKeys : batch.map((c) => c.id)))
  async function deletePicked() {
    if (deleting || !deleteCards.length) return
    setDeleting(true)
    setDeleteError('')
    try {
      const count = deleteCards.length
      const contactsCount = selectedCount
      const wasContacts = isContacts
      await store.remove(deleteCards)
      setPicked(new Set())
      setSelecting(false)
      setConfirm(null)
      report(
        wasContacts
          ? `Deleted ${contactsCount} contact${contactsCount === 1 ? '' : 's'} (${plural(count)})`
          : `Deleted ${plural(count)}`,
      )
    } catch {
      setDeleteError('Could not delete. Check device storage and try again.')
    } finally {
      setDeleting(false)
    }
  }
  const resume = async () => {
    if (selected.end) await store.newSession(null, selected)
    navigate('Scanner')
  }
  return (
    <>
      {selected && (
        <button class="link back" onClick={() => select(null)}>
          <ArrowLeft size={16} />
          All sessions
        </button>
      )}
      <div class="heading">
        <div>
          <h1>{selected?.name || scope}</h1>
          <p>
            {selected
              ? when(selected.time) + ' · ' + plural(batch.length)
              : isContacts
                ? 'Matching cards are grouped across all your sessions.'
                : 'Revisit a batch, resume scanning or export its contacts.'}
          </p>
        </div>
        <div class="inline">
          {isContacts && hits.length > 0 && !selecting && (
            <button class="btn" onClick={startSelecting}>
              Select
            </button>
          )}
          {selected && (
            <button class="btn" onClick={resume}>
              <ScanLine />
              {selected.end ? 'Resume' : 'Scanner'}
            </button>
          )}
          {isContacts || selected ? (
            <ExportButton open={open} cards={exporting} text="Export" />
          ) : (
            <button class="btn primary" onClick={() => open({ create: true })}>
              <Plus />
              New session
            </button>
          )}
        </div>
      </div>
      <section class="panel library">
        {isContacts ? (
          <>
            <div class="filter">
              <Search size={19} />
              <input
                type="search"
                aria-label="Search contacts"
                placeholder="Search contacts, companies or numbers"
                value={search}
                onInput={(e) => {
                  if (selecting) {
                    setSelecting(false)
                    setPicked(new Set())
                  }
                  setSearch(e.target.value)
                }}
              />
              <span class="badge">{hits.length}</span>
            </div>
            {selecting && (
              <BulkBar
                count={selectedCount}
                total={total}
                onAll={selectAll}
                onClear={clearPicked}
                onDelete={() => {
                  setDeleteError('')
                  setConfirm('contacts')
                }}
                onDone={stopSelecting}
              />
            )}
            {hits.map((g) => {
              const key = g.members[0].id
              const on = picked.has(key)
              return (
                <button
                  key={key}
                  class={`row${selecting ? ' selectable' : ''}${on ? ' selected' : ''}`}
                  aria-pressed={selecting ? on : undefined}
                  aria-label={selecting ? `${on ? 'Deselect' : 'Select'} contact ${titleOf(g.fields)}` : undefined}
                  onClick={() =>
                    selecting
                      ? toggle(key)
                      : open(g.members.length > 1 ? { group: g } : { card: g.members[0] })
                  }
                >
                  {selecting && <SelectBox checked={on} />}
                  <div class="avatar">{titleOf(g.fields).slice(0, 1).toUpperCase()}</div>
                  <div>
                    <strong>{titleOf(g.fields)}</strong>
                    <span>{subtitle(g.fields)}</span>
                  </div>
                  {g.members.length > 1 && (
                    <small class="tag">
                      <CopyCheck size={14} />
                      {g.members.length} scans
                    </small>
                  )}
                  <span class="secondary">{find(g.members[0])}</span>
                  {!selecting && <ChevronRight />}
                </button>
              )
            })}
            {!hits.length && (
              <div class="empty">
                <EmptyArt />
                <h3>{q ? 'No matching contacts' : 'No contacts yet'}</h3>
                <button class="link" onClick={() => (q ? setSearch('') : navigate('Scanner'))}>
                  {q ? 'Clear search' : 'Go to scanner'}
                </button>
              </div>
            )}
          </>
        ) : selected ? (
          <>
            <div class="filter">
              <h2 class="push">Scans</h2>
              {batch.length > 0 && !selecting && (
                <button class="link select-entry" onClick={startSelecting}>
                  Select
                </button>
              )}
              {!selecting && (
                <>
                  <button class="icon" aria-label="Rename session" onClick={() => open({ rename: selected })}>
                    <Pencil size={17} />
                  </button>
                  <button
                    class="icon red"
                    aria-label="Delete session"
                    disabled={batch.some((c) => c.pending)}
                    onClick={() => open({ remove: selected, batch, after: () => select(null) })}
                  >
                    <Trash2 size={18} />
                  </button>
                </>
              )}
            </div>
            {selecting && (
              <BulkBar
                count={selectedCount}
                total={total}
                onAll={selectAll}
                onClear={clearPicked}
                onDelete={() => {
                  setDeleteError('')
                  setConfirm('scans')
                }}
                onDone={stopSelecting}
              />
            )}
            {!selecting && <SortActions cards={batch} open={open} session={selected} />}
            {batch.length ? (
              batch.map((c) => (
                <CardRow
                  key={c.id}
                  card={c}
                  open={open}
                  duplicate={matches.has(c.id)}
                  selecting={selecting}
                  selected={picked.has(c.id)}
                  onToggle={toggle}
                />
              ))
            ) : (
              <div class="empty">
                <EmptyArt />
                <h3>No cards in this session</h3>
              </div>
            )}
          </>
        ) : (
          sessions.map((s) => (
            <button key={s.id} class="row" onClick={() => select(s.id)}>
              <div class="avatar">
                <Layers />
              </div>
              <div>
                <strong>{s.name}</strong>
                <span>{when(s.time)}</span>
              </div>
              {!s.end && <small class="tag">Active</small>}
              <small>{plural(cards.filter((c) => c.sid === s.id).length)}</small>
              <ChevronRight />
            </button>
          ))
        )}
      </section>
      {confirm && (
        <DeleteSelected
          kind={confirm}
          count={selectedCount}
          scans={deleteCards.length}
          busy={deleting}
          error={deleteError}
          close={() => !deleting && setConfirm(null)}
          confirm={deletePicked}
        />
      )}
    </>
  )
}

function App() {
  const [data, update] = useState(store.snapshot()),
    [tab, setTab] = useState('Scanner')
  const [modal, open] = useState(null),
    [toast, setToast] = useState('')
  const installer = useInstall(report)
  const showInstall = () => open({ install: true })
  const [blocked, setBlocked] = useState(false)
  const updates = useUpdates()
  const { offline, available } = updates
  const timer = useRef()
  function report(text) {
    clearTimeout(timer.current)
    setToast(text)
    timer.current = setTimeout(() => setToast(''), 3600)
  }
  function close() {
    open(null)
  }
  function navigate(t) {
    close()
    setTab(t)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    store.init(update, report).catch((e) => {
      console.error(e)
      setBlocked(true)
    })
  }, [])
  useEffect(() => {
    if (modal?.install && !installer.kind) close()
  }, [modal, installer.kind])
  const { cards, sessions, settings, importing } = data
  const current = sessions.find((s) => !s.end)
  const batch = cards.filter((c) => c.sid === current?.id)
  const contacts = useMemo(
    () =>
      groups(
        cards.filter((c) => !c.pending),
        settings.region,
      ),
    [cards, settings.region],
  )
  const matches = new Set(
    contacts.filter((g) => g.members.length > 1).flatMap((g) => g.members.map((c) => c.id)),
  )
  const showExport = (list) => open({ export: list })
  return (
    <>
      <header>
        <div class="container top">
          <button class="brand" onClick={() => navigate('Scanner')}>
            <img src="./mark.svg" alt="" />
            Cardflow
          </button>
          <nav>
            {tabs.map(([name, Icon]) => (
              <button
                key={name}
                aria-current={name === tab ? 'page' : undefined}
                onClick={() => navigate(name)}
              >
                <Icon />
                {name}
              </button>
            ))}
          </nav>
          <div class="tools">
            {installer.promote && !available && (
              <button class="btn install" onClick={showInstall}>
                <Download />
                Install app
              </button>
            )}
            <button class="icon" aria-label="Settings" onClick={() => open({ settings: true })}>
              <Cog size={21} />
            </button>
          </div>
        </div>
      </header>
      <main class="container">
        {available && (
          <div class="notice app-update" role="status">
            <Download />
            <div>
              <strong>Cardflow {available} is ready</strong>
              <p>Finish any open scans, then reload. Your saved cards stay on this device.</p>
            </div>
            <button class="btn primary" onClick={() => location.reload()}>
              Reload now
            </button>
          </div>
        )}
        {blocked ? (
          <div class="notice">
            <TriangleAlert />
            Enable browser storage and reload to save scans on this device.
          </div>
        ) : !current ? (
          <div class="empty">
            <LoaderCircle class="spin" />
          </div>
        ) : tab === 'Scanner' ? (
          <>
            <div class="heading">
              <div>
                <h1>Card scanner</h1>
                <p>
                  {settings.auto
                    ? 'Add photos or hold cards in view for automatic capture.'
                    : 'Add photos or use the camera and tap the shutter.'}{' '}
                  <button class="link tour-link" onClick={() => open({ tips: true })}>
                    How to scan
                  </button>
                </p>
              </div>
              <button
                class={`status ${offline === 'Offline ready' ? 'ready' : ''}`}
                onClick={() => open({ settings: true })}
              >
                <i />
                {offline}
              </button>
            </div>
            <div class="workspace">
              <CameraView
                settings={settings}
                paused={!!modal}
                report={report}
                importing={importing}
                count={batch.length}
                pairing={!!modal?.pair}
                startPair={() => open({ pair: true })}
              />
              <CurrentSession
                current={current}
                importing={importing}
                cards={batch}
                open={open}
                matches={matches}
                report={report}
              />
            </div>
            <div class="under">
              <div>
                <ShieldCheck size={17} />
                Cards are processed and stored on this device.
              </div>
              <button class="link bottom-guide" onClick={() => open({ tips: true })}>
                <Lightbulb size={17} />
                How to scan
              </button>
            </div>
          </>
        ) : (
          <Library
            key={tab}
            {...{ cards, sessions, contacts, scope: tab, open, navigate, matches, report }}
          />
        )}
      </main>
      {modal?.settings && <Settings {...{ settings, close, updates, installer, showInstall }} />}
      {modal?.install && installer.kind && <InstallCardflow installer={installer} close={close} />}
      {modal?.tips && (
        <Dialog title="How to scan" close={close}>
          <Tour close={close} />
        </Dialog>
      )}
      {(modal?.rename || modal?.create) && (
        <SessionName
          session={modal.rename}
          close={close}
          done={() => {
            if (modal.create) navigate('Scanner')
            else close()
          }}
        />
      )}
      {modal?.sort && (
        <SortCards
          cards={cards.filter((c) => c.sid === modal.sort)}
          initial={modal.view}
          {...{ close, report, showExport }}
          addBack={(card) => open({ pair: true, original: card })}
        />
      )}
      {modal?.card && (
        <Review
          {...{ card: modal.card, close, showExport, report }}
          addBack={(card) => open({ pair: true, original: card })}
        />
      )}
      {modal?.pair && (
        <PairScan
          card={modal.original}
          close={close}
          goBack={() => open({ card: modal.original })}
          settings={settings}
          report={report}
        />
      )}
      {modal?.export && <Export cards={modal.export} data={data} close={close} />}
      {modal?.group && (
        <MatchingScans
          group={modal.group}
          contacts={contacts}
          sessions={sessions}
          open={open}
          close={close}
          report={report}
        />
      )}
      {modal?.remove && (
        <Dialog title="Delete session?" close={close}>
          <p>
            This will permanently delete “{modal.remove.name}” and its {plural(modal.batch.length)} from
            this device.
          </p>
          <div class="actions">
            <button class="btn" onClick={close}>
              Cancel
            </button>
            <button
              class="btn danger"
              onClick={async () => {
                await store.remove(modal.batch, modal.remove)
                modal.after()
                close()
              }}
            >
              Delete session
            </button>
          </div>
        </Dialog>
      )}
      {(importing || toast) && (
        <div class="toast" role="status">
          {importing ? `Adding photo ${importing.index} of ${importing.total}…` : toast}
        </div>
      )}
    </>
  )
}

render(<App />, document.getElementById('app'))
