import { useRef, useState } from 'preact/hooks'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Layers,
  LayoutGrid,
  Minus,
  Plus,
  ScanLine,
  SlidersHorizontal,
} from 'lucide-preact'
import { Dialog } from './Dialogs.jsx'
import './layout.css'

const presets = [
  { rows: 1, cols: 1, title: 'One card', description: 'Use the full image' },
  { rows: 1, cols: 2, title: 'Side by side', description: '2 cards across' },
  { rows: 2, cols: 1, title: 'Stacked', description: '2 cards down' },
  { rows: 2, cols: 2, title: 'Four cards', description: '2 rows of 2' },
]

function presetFor(layout) {
  return presets.find((p) => p.rows === layout?.rows && p.cols === layout?.cols)
}

function countLabel({ rows, cols }) {
  return rows * cols === 1 ? '1 card' : `${rows * cols} cards`
}

// Each miniature has the same landmarks as a real business card. Keep the
// individual cards upright regardless of the number of rows and columns.
function MiniCards({ layout: { rows, cols } }) {
  const w = 90,
    h = 54
  return (
    <svg
      class="mini-cards"
      aria-hidden="true"
      viewBox={`0 0 ${w * cols - 8} ${h * rows - 8}`}
      fill="none"
    >
      {Array.from({ length: rows * cols }, (_, i) => (
        <g key={i} transform={`translate(${(i % cols) * w} ${Math.floor(i / cols) * h})`}>
          <rect
            x="1"
            y="1"
            width="80"
            height="44"
            rx="6"
            fill="white"
            stroke="#93b4f8"
            stroke-width="2"
          />
          <rect x="8" y="10" width="23" height="25" rx="4" fill="#d7e6ff" />
          <circle cx="19.5" cy="18" r="4.5" fill="#5886eb" />
          <path d="M12 30a7.5 6 0 0 1 15 0Z" fill="#5886eb" />
          <path d="M40 15H70" stroke="#376ae2" stroke-width="5" stroke-linecap="round" />
          <path d="M40 24H61M40 31H55" stroke="#a4bff5" stroke-width="3" stroke-linecap="round" />
        </g>
      ))}
    </svg>
  )
}

export function LayoutButton({ layout, open }) {
  const title = layout?.overlap ? 'Overlap' : presetFor(layout)?.title
  return (
    <button
      class={`cam-icon layout-button${layout ? ' fixed-layout' : ''}`}
      aria-label="Card layout"
      aria-haspopup="dialog"
      title={layout ? `Card layout: ${title || countLabel(layout)}` : 'Card layout: Auto detect'}
      onClick={open}
    >
      {layout?.overlap ? (
        <Layers />
      ) : layout ? (
        <svg
          aria-hidden="true"
          class="layout-symbol"
          viewBox={`0 0 ${layout.cols * 12} ${layout.rows * 12}`}
        >
          {Array.from({ length: layout.cols * layout.rows }, (_, i) => (
            <rect
              key={i}
              x={1 + (i % layout.cols) * 12}
              y={1 + Math.floor(i / layout.cols) * 12}
              width="10"
              height="10"
              rx="2"
              fill="currentColor"
            />
          ))}
        </svg>
      ) : (
        <LayoutGrid />
      )}
      {layout ? title || countLabel(layout) : 'Layout'}
    </button>
  )
}

export function LayoutGuide({ layout }) {
  if (layout.overlap)
    return (
      <div class="layout-guide">
        <Layers size={52} />
        <span>Overlapping cards · Review before saving</span>
      </div>
    )
  return (
    <div class="layout-guide">
      <MiniCards layout={layout} />
      <span>
        {layout.rows * layout.cols === 1
          ? 'Fill the frame with one card'
          : `Fit one card in each of the ${layout.rows * layout.cols} boxes`}
      </span>
    </div>
  )
}

export function GridLines({ layout: { rows, cols } }) {
  return (
    <svg class="grid-lines" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
      {Array.from({ length: cols - 1 }, (_, i) => (
        <line
          key={`x${i}`}
          x1={((i + 1) * 100) / cols}
          x2={((i + 1) * 100) / cols}
          y1="0"
          y2="100"
          vector-effect="non-scaling-stroke"
        />
      ))}
      {Array.from({ length: rows - 1 }, (_, i) => (
        <line
          key={`y${i}`}
          y1={((i + 1) * 100) / rows}
          y2={((i + 1) * 100) / rows}
          x1="0"
          x2="100"
          vector-effect="non-scaling-stroke"
        />
      ))}
    </svg>
  )
}

function Stepper({ axis, value, change }) {
  return (
    <div class="grid-stepper">
      <span>{axis}</span>
      <div>
        <button aria-label={`Fewer ${axis}`} disabled={value === 1} onClick={() => change(value - 1)}>
          <Minus size={18} />
        </button>
        <strong>{value}</strong>
        <button aria-label={`More ${axis}`} disabled={value === 5} onClick={() => change(value + 1)}>
          <Plus size={18} />
        </button>
      </div>
    </div>
  )
}

export function LayoutPicker({ layout, select, close }) {
  const customActive = !!layout && !layout.overlap && !presetFor(layout)
  const [custom, showCustom] = useState(false)
  const [draft, edit] = useState(layout?.rows ? layout : { rows: 3, cols: 2 })
  const customButton = useRef(),
    backButton = useRef()
  function switchView(next) {
    showCustom(next)
    requestAnimationFrame(() =>
      (next ? backButton : customButton).current?.focus({ preventScroll: true }),
    )
  }
  return (
    <Dialog title={custom ? 'Custom grid' : 'Card layout'} close={close}>
      {custom ? (
        <div class="layout-picker custom-layout">
          <button ref={backButton} class="link" onClick={() => switchView(false)}>
            <ArrowLeft size={16} />
            All layouts
          </button>
          <div class="custom-preview">
            <MiniCards layout={draft} />
            <strong aria-live="polite" aria-atomic="true">
              {countLabel(draft)} · {draft.rows} down, {draft.cols} across
            </strong>
          </div>
          <Stepper axis="Rows" value={draft.rows} change={(rows) => edit({ ...draft, rows })} />
          <Stepper axis="Columns" value={draft.cols} change={(cols) => edit({ ...draft, cols })} />
          <button class="btn primary" onClick={() => select(draft)}>
            <Check />
            Use {draft.rows} × {draft.cols} grid
          </button>
        </div>
      ) : (
        <div class="layout-picker">
          <div class="layout-presets layout-modes">
            <button aria-pressed={!layout} onClick={() => select(null)}>
              <ScanLine />
              <span>
                Auto detect<small>Cards with gaps</small>
              </span>
              {!layout && <Check class="selected-mark" />}
            </button>
            <button aria-pressed={!!layout?.overlap} onClick={() => select({ overlap: true })}>
              <Layers />
              <span>
                Overlap<small>Review each crop</small>
              </span>
              {layout?.overlap && <Check class="selected-mark" />}
            </button>
          </div>
          <div class="layout-presets">
            {presets.map((p) => {
              const selected = presetFor(layout) === p
              return (
                <button
                  key={p.title}
                  aria-pressed={selected}
                  onClick={() => select({ rows: p.rows, cols: p.cols })}
                >
                  <MiniCards layout={p} />
                  <span>
                    {p.title}
                    <small>{p.description}</small>
                  </span>
                  {selected && <Check class="selected-mark" />}
                </button>
              )
            })}
          </div>
          <button
            ref={customButton}
            class="layout-row"
            aria-pressed={customActive}
            onClick={() => switchView(true)}
          >
            <SlidersHorizontal />
            <span>
              Custom grid
              <small>
                {customActive
                  ? `${countLabel(layout)} · ${layout.rows} down, ${layout.cols} across`
                  : 'Up to 5 rows and 5 columns'}
              </small>
            </span>
            {customActive ? <Check class="selected-mark" /> : <ChevronRight size={18} />}
          </button>
          <p class="layout-help">
            For overlapping cards, use the shutter or Add photos. Hidden details can’t be read. For grids,
            fit one card per box.
          </p>
        </div>
      )}
    </Dialog>
  )
}
