// The idle view is an illustration, never a camera or a saved contact.
export function ScannerArt() {
  return (
    <svg viewBox="0 0 440 272" class="art" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="surface" x1="0" y1="0" x2="1" y2="1">
          <stop stop-color="#91bdff" />
          <stop offset=".33" stop-color="#578afa" />
          <stop offset=".68" stop-color="#315df0" />
          <stop offset="1" stop-color="#273ace" />
        </linearGradient>
        <linearGradient id="glass" x1="0" y1="0" x2=".92" y2=".9">
          <stop stop-color="#729afa" />
          <stop offset=".52" stop-color="#3e589d" />
          <stop offset="1" stop-color="#18295e" />
        </linearGradient>
        <linearGradient id="rim" x1="0" y1="0" x2=".8" y2="1">
          <stop stop-color="#ecf7ff" />
          <stop offset="1" stop-color="#87aaff" stop-opacity=".45" />
        </linearGradient>
        <linearGradient id="beam">
          <stop stop-color="#3fabff" stop-opacity="0" />
          <stop offset=".12" stop-color="#4bafff" />
          <stop offset=".5" stop-color="#e9ffff" />
          <stop offset=".88" stop-color="#62ceff" />
          <stop offset="1" stop-color="#4799ff" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#22a0ff" stop-opacity="0" />
          <stop offset="1" stop-color="#48e1ff" stop-opacity=".34" />
        </linearGradient>
        <clipPath id="card">
          <rect x="93" y="62" width="254" height="151" rx="16" />
        </clipPath>
        <filter id="halo" x="-50%" y="-900%" width="200%" height="1900%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id="shadow" x="-60%" y="-65%" width="220%" height="250%">
          <feDropShadow dx="1" dy="13" stdDeviation="16" flood-opacity=".43" flood-color="#020d3e" />
        </filter>
      </defs>
      <g filter="url(#shadow)">
        <rect
          x="99"
          y="57"
          width="250"
          height="150"
          rx="16"
          transform="rotate(10 224 132)"
          fill="url(#glass)"
          stroke="#a0beff"
          stroke-opacity=".65"
        />
        <g transform="rotate(-8 220 137)">
          <rect x="93" y="65" width="254" height="151" rx="16" fill="#203b9e" stroke="#7095ff" />
          <rect
            x="93"
            y="62"
            width="254"
            height="151"
            rx="16"
            fill="url(#surface)"
            stroke="url(#rim)"
            stroke-width="1.5"
          />
          <g clip-path="url(#card)">
            {Array.from({ length: 36 }, (_, i) => (
              <path
                key={i}
                d={`M${186 + i * 4} 238 C${260 + i * 2} ${188 - i * 1.3} ${294 + i} ${236 - i * 4.2} 366 ${58 + i * 2}`}
                stroke="#b6faff"
                stroke-width=".85"
                opacity={0.1 + i * 0.009}
              />
            ))}
          </g>
          <circle cx="147" cy="116" r="29" fill="#d9eeff" opacity=".28" />
          <g fill="#f3f9ff">
            <circle cx="147" cy="109" r="9.7" />
            <path d="M129 132a18 13 0 0 1 36 0q-18 16-36 0" />
            <rect x="190" y="101" width="101" height="10" rx="5" />
            <rect x="190" y="121" width="69" height="7" rx="3.5" opacity=".65" />
            <rect x="119" y="163" width="112" height="6.8" rx="3.4" opacity=".82" />
            <rect x="119" y="179" width="80" height="6.8" rx="3.4" opacity=".6" />
          </g>
          <g stroke="white" stroke-width="3" opacity=".88" transform="translate(286 151)">
            <path d="M1 1h12v12H1z M22 1h12v12H22z M1 22h12v12H1z" />
            <path d="M5 7h4m17 0h4M5 28h4m10-10h5v6h5v5h6m-16-2v7h6m6-17v4h5m-9 12h4M0 18h7m6 0h3" />
          </g>
        </g>
      </g>
      <g class="beam">
        <path d="M29 81H411V142H29z" fill="url(#glow)" opacity=".52" />
        <rect x="13" y="140" width="414" height="5" rx="2.5" fill="#00baff" filter="url(#halo)" />
        <rect x="10" y="141.5" width="420" height="2.5" rx="1.25" fill="url(#beam)" />
      </g>
    </svg>
  )
}

export function EmptyArt() {
  return (
    <svg viewBox="0 0 120 90" width="110" fill="none" aria-hidden="true">
      <circle cx="60" cy="45" r="44" fill="#f3f6fd" />
      <g stroke="#bbc9e1" stroke-width="1.6">
        <rect x="26" y="23" width="64" height="44" rx="6" transform="rotate(-11 58 45)" fill="#e9effb" />
        <rect x="30" y="29" width="65" height="43" rx="6" fill="white" transform="rotate(5 63 50)" />
      </g>
      <g transform="rotate(5 63 50)">
        <circle cx="47" cy="49" r="9.5" fill="#e5ecfa" />
        <path d="M63 45h21m-21 8h13" stroke="#c7d4eb" stroke-width="3.6" stroke-linecap="round" />
      </g>
      <path
        d="M99 14v10m-5-5h10M14 56v6m-3-3h6"
        stroke="#84a6fc"
        stroke-width="2"
        stroke-linecap="round"
      />
    </svg>
  )
}
