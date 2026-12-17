import { useState } from 'preact/hooks'
import { Check, ArrowLeft } from 'lucide-preact'
import { labels } from './contacts.js'

export function PickText({ source, url, apply, cancel }) {
  const lines = source.lines?.length
    ? source.lines
    : source.raw
        .split('\n')
        .filter(Boolean)
        .map((text) => ({ text }))
  const [selected, select] = useState(null),
    [field, choose] = useState('name'),
    [size, setSize] = useState()
  const line = lines[selected]
  return (
    <div class="pick-text">
      <p>Tap a box or choose a line below to fill a contact field.</p>
      <div class="box-photo">
        <img
          src={url}
          alt="Choose text on this card"
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget
            setSize({ w, h })
          }}
        />
        {size &&
          lines.map(
            ({ x, y, w, h, text }, i) =>
              w > 0 &&
              h > 0 && (
                <button
                  type="button"
                  key={i}
                  aria-label={`Select ${text}`}
                  aria-pressed={selected === i}
                  onClick={() => select(i)}
                  style={{
                    left: `${(100 * x) / size.w}%`,
                    top: `${(100 * y) / size.h}%`,
                    width: `${(100 * w) / size.w}%`,
                    height: `${(100 * h) / size.h}%`,
                  }}
                />
              ),
          )}
      </div>
      <select
        aria-label="Recognized text"
        value={selected ?? ''}
        onChange={(e) => select(Number(e.currentTarget.value))}
      >
        <option value="" disabled>
          Choose a line…
        </option>
        {lines.map(({ text }, i) => (
          <option value={i} key={i}>
            {text}
          </option>
        ))}
      </select>
      {line && (
        <div class="picked-value">
          <strong>{line.text}</strong>
          {Number.isFinite(line.confidence) && (
            <small>OCR confidence: {Math.round(line.confidence * 100)}%</small>
          )}
        </div>
      )}
      <label>
        Replace field
        <select
          aria-label="Replace field"
          value={field}
          onChange={(e) => choose(e.currentTarget.value)}
        >
          {Object.entries(labels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div class="pair">
        <button class="link" onClick={cancel}>
          <ArrowLeft size={16} />
          Review
        </button>
        <button class="btn primary" disabled={!line} onClick={() => apply(field, line.text)}>
          <Check />
          Use text
        </button>
      </div>
    </div>
  )
}
