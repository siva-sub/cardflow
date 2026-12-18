import { useState } from 'preact/hooks'
import { Copy, FileDown, QrCode } from 'lucide-preact'
import { normalize, parseCode, qrKind, vCards } from './contacts.js'
import { download, fileStem } from './outputs.js'

export function QRSource({ text, index, count, region, collapsed = false }) {
  const [message, setMessage] = useState('')
  const kind = qrKind(text)
  const contact = kind === 'vCard' || kind === 'MECARD'
  const fields = contact && normalize(parseCode(text), region)
  const hasContact = contact && Object.values(fields).some(Boolean)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMessage('Copied')
    } catch {
      setMessage('Select the original text to copy it.')
    }
  }
  function saveCode() {
    const data = vCards([{ fields, qr: [text] }])
    download(data, 'text/vcard', `${fileStem(fields.name || fields.company || 'contact')}-qr.vcf`)
  }
  return (
    <details class="qr-source" open={!collapsed && index === 0}>
      <summary>
        <QrCode size={16} /> QR · {kind}
        {count > 1 && ` ${index + 1}`}
      </summary>
      {hasContact ? (
        <>
          <div class="qr-person">
            <strong>{fields.name || fields.company || 'Contact card'}</strong>
            {[fields.title, fields.name && fields.company, fields.email, fields.phone]
              .filter(Boolean)
              .map((value, i) => (
                <span key={i}>{value}</span>
              ))}
          </div>
          <button class="link" onClick={saveCode}>
            <FileDown size={16} />
            Save QR contact (.vcf)
          </button>
          <p class="small">
            Only the details from this QR code. For printed details and edits too, use Export.
          </p>
          <details>
            <summary>Original QR data</summary>
            <pre>{text}</pre>
          </details>
        </>
      ) : (
        <pre>{text}</pre>
      )}
      <button class="link" onClick={copy}>
        <Copy size={15} />
        Copy data
      </button>
      {message && (
        <span class="copy-result" role="status">
          {message}
        </span>
      )}
    </details>
  )
}
