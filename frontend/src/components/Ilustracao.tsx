import { Meeple } from './Logo'

// Composição decorativa da home: tabuleiro, dados, cartas e meeples.
// Feita em SVG para não depender de fotos de banco de imagens.
export default function Ilustracao() {
  return (
    <svg className="ilustracao" viewBox="0 0 480 420" aria-hidden="true" focusable="false">
      {/* tabuleiro */}
      <g transform="rotate(-8 240 230)">
        <rect x="70" y="90" width="340" height="280" rx="22" fill="#3d3059" />
        <rect x="90" y="110" width="300" height="240" rx="12" fill="#2f8f76" />
        {[0, 1, 2, 3, 4].map((l) =>
          [0, 1, 2, 3, 4, 5].map((c) => (
            <rect
              key={`${l}-${c}`}
              x={102 + c * 47}
              y={122 + l * 45}
              width="40"
              height="38"
              rx="6"
              fill={(l + c) % 3 === 0 ? '#f2b33d' : (l + c) % 3 === 1 ? '#fbf6ec' : '#eba7a0'}
              opacity={(l + c) % 2 ? 0.95 : 0.75}
            />
          )),
        )}
      </g>

      {/* cartas */}
      <g transform="rotate(14 400 110)">
        <rect x="350" y="40" width="96" height="134" rx="12" fill="#fbf6ec" stroke="#2b2140" strokeWidth="4" />
        <circle cx="398" cy="107" r="24" fill="#c2410c" />
      </g>
      <g transform="rotate(4 390 120)">
        <rect x="336" y="56" width="96" height="134" rx="12" fill="#fff" stroke="#2b2140" strokeWidth="4" />
        <path d="M384 92l12 24 26 4-19 18 5 26-24-13-24 13 5-26-19-18 26-4z" fill="#f2b33d" />
      </g>

      {/* dados */}
      <g transform="rotate(-14 90 320)">
        <rect x="40" y="272" width="96" height="96" rx="20" fill="#c2410c" />
        {[
          [64, 296],
          [112, 296],
          [88, 320],
          [64, 344],
          [112, 344],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="8" fill="#fbf6ec" />
        ))}
      </g>
      <g transform="rotate(10 170 360)">
        <rect x="132" y="322" width="74" height="74" rx="16" fill="#fbf6ec" stroke="#2b2140" strokeWidth="4" />
        {[
          [152, 342],
          [186, 376],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="7" fill="#2b2140" />
        ))}
      </g>

      {/* meeples (as duas irmãs) */}
      <g transform="translate(250 170)">
        <svg width="92" height="92" viewBox="0 0 32 32">
          <Meeple cor="#c2410c" />
        </svg>
      </g>
      <g transform="translate(316 196)">
        <svg width="74" height="74" viewBox="0 0 32 32">
          <Meeple cor="#f2b33d" />
        </svg>
      </g>
    </svg>
  )
}
