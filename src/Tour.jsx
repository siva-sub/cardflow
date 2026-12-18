import { useState } from 'preact/hooks'
import { Check, ArrowRight, FileDown, QrCode, ScanLine } from 'lucide-preact'

const steps = [
  [
    'Show your cards',
    'Choose Add photos to select one or more pictures. On a computer, you can also drag photos onto the Scanner tab. For a live scan, start the camera and keep all four edges in view.',
    'Cards close together? Tap Layout and choose the picture that matches them. Fit one card in each box.',
  ],
  [
    'Swap as soon as you see Saved',
    'Pause briefly until each card has its own green outline. The camera snaps automatically. Bring in the next cards while the previous ones are being read.',
    'Two-sided card? Choose Front & back before starting the camera, or tap + Add back when reviewing a scan.',
  ],
  [
    'Review and export',
    'Tap a scan to check the contact. If a line went into the wrong field, use Pick text to put it where it belongs. Save, then export.',
    'Latin, Chinese and Korean text are checked automatically. Choose a preferred script in Settings.',
  ],
]

export function Tour({ close }) {
  const [step, go] = useState(0)
  const [title, text, note] = steps[step]
  return (
    <div class="tour">
      <div class={`scene step${step}`} key={step} aria-hidden="true">
        {[0, 1].map((i) => (
          <div key={i} class="demo-card">
            <span />
            <i />
            <i />
            <QrCode size={23} />
            <Check size={21} />
          </div>
        ))}
        {step === 1 && <div class="pass" />}
        {step === 2 && (
          <div class="finish">
            <FileDown />
            Export
          </div>
        )}
      </div>
      <div class="steps">
        {steps.map(([name], i) => (
          <button
            key={name}
            aria-label={name}
            aria-current={step === i ? 'step' : undefined}
            onClick={() => go(i)}
          />
        ))}
      </div>
      <div aria-live="polite">
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
      <div class="notice">
        <ScanLine />
        <p>{note}</p>
      </div>
      <div class="actions">
        <button class="link push" onClick={() => (step ? go(step - 1) : close())}>
          {step ? 'Back' : 'Skip'}
        </button>
        <button class="btn primary" onClick={() => (step === 2 ? close() : go(step + 1))}>
          {step === 2 ? 'Got it' : 'Next'}
          {step === 2 ? <Check /> : <ArrowRight />}
        </button>
      </div>
    </div>
  )
}
