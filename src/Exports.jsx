import { useMemo, useState, useRef } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import {
  ArrowLeft,
  ChevronRight,
  Contact,
  FileSpreadsheet,
  FileImage,
  FileJson,
  ListChecks,
  Mail,
  Printer,
  ScanText,
  Copy,
  Download,
  QrCode,
} from 'lucide-preact'
import QRCode from 'qrcode'
import { Dialog } from './Dialogs.jsx'
import { csv, groups, vCards } from './contacts.js'
import { download, fileStem, recipients, followUp, publicVCard, scanLog, archive } from './outputs.js'
import { imageFor } from './store.js'
import { photoBundle } from './photo-bundle.js'
import './exports.css'

const plural = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`
function Choice({ icon: Icon, label, note, action, disabled }) {
  return (
    <button class="choice" disabled={disabled} onClick={action}>
      <Icon />
      <div>
        <strong>{label}</strong>
        <p>{note}</p>
      </div>
      <ChevronRight />
    </button>
  )
}

function EmailList({ emails, filename }) {
  const [feedback, notify] = useState('')
  const input = useRef()
  async function copy() {
    try {
      await navigator.clipboard.writeText(emails.join(', '))
      notify('Addresses copied')
    } catch {
      input.current.select()
      notify('Select Copy from your device menu.')
    }
  }
  return (
    <div class="email-export">
      <p>Use Bcc to keep recipients private. Only email people who agreed to hear from you.</p>
      <textarea
        ref={input}
        aria-label="Email addresses"
        readOnly
        rows={Math.max(3, Math.min(emails.length, 8))}
        value={emails.join(', ')}
      />
      <div class="inline">
        <button class="btn primary" onClick={copy}>
          <Copy />
          Copy for Bcc
        </button>
        <button
          class="btn"
          onClick={() => download(emails.join('\r\n'), 'text/plain', `${filename}-emails.txt`)}
        >
          <Download />
          TXT
        </button>
      </div>
      <p role="status">{feedback}</p>
    </div>
  )
}

// Use vector modules for sharp printouts. QR codes contain contact data, never a remote URL.
function ContactCode({ contact }) {
  const image = useMemo(() => {
    try {
      const { modules } = QRCode.create(publicVCard(contact), { errorCorrectionLevel: 'M' })
      const edge = modules.size + 8
      let path = ''
      for (let i = 0; i < modules.data.length; i++)
        if (modules.data[i])
          path += `M${4 + (i % modules.size)} ${4 + Math.floor(i / modules.size)}h1v1h-1z`
      return (
        <svg
          role="img"
          aria-label="Contact QR code"
          viewBox={`0 0 ${edge} ${edge}`}
          shape-rendering="crispEdges"
        >
          <rect width={edge} height={edge} fill="white" />
          <path d={path} />
        </svg>
      )
    } catch {
      return <small>Too much data for a QR code. Use Phone contacts instead.</small>
    }
  }, [contact])
  return <div class="contact-code">{image}</div>
}

function Directory({ list, title }) {
  const [codes, toggle] = useState(list.length === 1)
  const sheet = (
    <div class={`directory ${list.length === 1 ? 'single-contact' : ''}`}>
      <h1>{title}</h1>
      {list.map((contact) => {
        const f = contact.fields
        return (
          <article key={contact.members[0].id}>
            <div>
              <strong>{f.name || f.company || 'Contact'}</strong>
              <span>{[f.title, f.name && f.company].filter(Boolean).join(' · ')}</span>
              {[f.email, f.phone, f.website, f.address].map((v, i) => v && <span key={i}>{v}</span>)}
            </div>
            {codes && <ContactCode contact={contact} />}
          </article>
        )
      })}
    </div>
  )
  return (
    <>
      <label class="pair print-option">
        Include contact QR codes
        <input type="checkbox" checked={codes} onChange={(e) => toggle(e.currentTarget.checked)} />
      </label>
      <p class="small">
        {codes ? 'Scan a code to import the details shown. ' : ''}Private notes, raw scans and original QR
        data are left out.
      </p>
      <button class="btn primary print-button" onClick={() => window.print()}>
        <Printer />
        Print or save as PDF
      </button>
      {sheet}
      {createPortal(
        <div class="print-copy" aria-hidden="true">
          {sheet}
        </div>,
        document.body,
      )}
    </>
  )
}

export function Export({ cards, data, close }) {
  const [view, show] = useState('')
  const [loading, busy] = useState(false)
  const [error, fail] = useState(false)
  const list = useMemo(() => groups(cards, data.settings.region), [cards, data.settings.region])
  const sessionIds = new Set(cards.map((c) => c.sid))
  const sessions = data.sessions.filter((s) => sessionIds.has(s.id))
  const emails = recipients(list)
  const title = sessions.length === 1 ? sessions[0].name : `${sessions.length} sessions`
  const filename = `cardflow-${fileStem(title)}-${new Date().toISOString().slice(0, 10)}`
  const missing = list.filter(({ fields: f }) => !f.email && !f.phone).length
  const directory = list.length === 1 ? 'Contact QR & print' : 'Printable directory'
  const photos = 'CSV with photos'
  const photoCount = cards.reduce((n, card) => n + (card.back ? 2 : 1), 0)
  async function save(kind) {
    if (loading) return
    busy(true)
    fail(false)
    try {
      if (kind === 'contacts') download(vCards(list), 'text/vcard', `${filename}.vcf`)
      if (kind === 'csv') download(csv(list, sessions), 'text/csv', `${filename}-contacts.csv`)
      if (kind === 'photos')
        download(await photoBundle(list, sessions, imageFor), 'application/zip', `${filename}-photos.zip`)
      if (kind === 'follow') download(followUp(list, sessions), 'text/csv', `${filename}-follow-up.csv`)
      if (kind === 'log') download(scanLog(list, sessions), 'text/csv', `${filename}-scans.csv`)
      if (kind === 'archive')
        download(await archive(list, sessions, imageFor), 'application/json', `${filename}.json`)
      close()
    } catch {
      fail(true)
      busy(false)
    }
  }
  return (
    <Dialog key={view} title={view || 'Export contacts'} close={() => !loading && close()}>
      {view && (
        <button
          class="link export-back"
          disabled={loading}
          onClick={() => {
            fail(false)
            show('')
          }}
        >
          <ArrowLeft size={16} />
          All formats
        </button>
      )}
      <div class="export-summary">
        <strong>{title}</strong>
        <span>
          {plural(cards.length, 'scan')} · {plural(list.length, 'unique contact')}
        </span>
        {!!missing && <small>{missing} without phone or email</small>}
      </div>
      {view === photos ? (
        <div class="email-export">
          <div class="notice">
            <FileImage />
            <div>
              <strong>{plural(photoCount, 'card photo')} · ZIP</strong>
              <p>
                Includes all saved fronts and backs, even for matching scans. Photos can contain sensitive
                details.
              </p>
            </div>
          </div>
          <p>
            Extract the ZIP. Open <strong>index.html</strong> to see the cards, or import{' '}
            <strong>contacts.csv</strong> into a spreadsheet. Each row lists its photo files.
          </p>
          <button class="btn primary" onClick={() => save('photos')} disabled={loading}>
            <Download />
            {loading ? 'Preparing ZIP…' : 'Download ZIP'}
          </button>
          {error && (
            <p role="alert">
              Could not include every photo. Check the saved images or try a smaller selection.
            </p>
          )}
        </div>
      ) : view === directory ? (
        <Directory list={list} title={title} />
      ) : view ? (
        <EmailList emails={emails} filename={filename} />
      ) : (
        <div class="choices export-list">
          <Choice
            icon={Contact}
            label="Phone contacts"
            note="VCF · Apple, Android or Google Contacts"
            action={() => save('contacts')}
            disabled={loading}
          />
          <Choice
            icon={FileSpreadsheet}
            label="Spreadsheet or CRM"
            note="CSV · One row per contact, with QR data"
            action={() => save('csv')}
            disabled={loading}
          />
          <Choice
            icon={FileImage}
            label={photos}
            note="ZIP · Contact rows, card images and a photo gallery"
            action={() => {
              fail(false)
              show(photos)
            }}
            disabled={loading}
          />
          <Choice
            icon={ListChecks}
            label="Follow-up tracker"
            note="CSV · Owner, next step, due date and status"
            action={() => save('follow')}
            disabled={loading}
          />
          <Choice
            icon={Mail}
            label="Email list"
            note={
              emails.length
                ? `${emails.length} unique ${emails.length === 1 ? 'address' : 'addresses'} · Copy or save as TXT`
                : 'No email addresses in this selection'
            }
            action={() => show('Email list')}
            disabled={loading || !emails.length}
          />
          <Choice
            icon={list.length === 1 ? QrCode : Printer}
            label={directory}
            note="Print or PDF · Optional vCard QR codes"
            action={() => show(directory)}
            disabled={loading}
          />
          <h3>Original scans</h3>
          <Choice
            icon={ScanText}
            label="Scan log"
            note="CSV · Every scan, OCR text and QR contents"
            action={() => save('log')}
            disabled={loading}
          />
          <Choice
            icon={FileJson}
            label="Full scan archive"
            note="JSON · All details, raw data and images"
            action={() => save('archive')}
            disabled={loading}
          />
          {loading && <p role="status">Preparing download…</p>}
          {error && <p role="alert">Could not create the file. Try a smaller batch.</p>}
        </div>
      )}
    </Dialog>
  )
}
