/**
 * Four small drawings of a wedding day for the first visit: no picture of anybody, colours of their own so that
 * they read as photographs in every theme.
 */
const FLOWER = [
  [0, -11],
  [10, -4],
  [6, 9],
  [-6, 9],
  [-10, -4],
] as const;

function Flower({ x, y, fill, size = 1 }: { x: number; y: number; fill: string; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      {FLOWER.map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="8.5" fill={fill} />
      ))}
      <circle r="6" fill="#f2c14e" />
    </g>
  );
}

function Toast() {
  return (
    <>
      <rect width="120" height="150" fill="#7c3a3f" />
      <rect y="90" width="120" height="60" fill="#a9583f" />
      {[
        [14, 24],
        [30, 112],
        [96, 34],
        [104, 100],
        [58, 14],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="4" fill="#e9b97a" opacity=".55" />
      ))}
      <g stroke="#fdf0d5" strokeWidth="2.5" fill="none" strokeLinecap="round">
        <g transform="rotate(14 46 80)">
          <path d="M32 52h28c0 20-6 30-14 30s-14-10-14-30Z" />
          <path d="M46 82v32M35 114h22" />
        </g>
        <g transform="rotate(-14 74 80)">
          <path d="M60 52h28c0 20-6 30-14 30s-14-10-14-30Z" />
          <path d="M74 82v32M63 114h22" />
        </g>
        <path d="M60 26v12M45 32l6 9M75 32l-6 9" />
      </g>
    </>
  );
}

function Bouquet() {
  return (
    <>
      <rect width="120" height="150" fill="#d3ded0" />
      <g stroke="#4f6b45" strokeWidth="4" fill="none" strokeLinecap="round">
        <path d="M60 140V70M44 140l14-62M76 140 62 78" />
      </g>
      <Flower x={42} y={56} fill="#c4666a" />
      <Flower x={78} y={54} fill="#fdf6ee" />
      <Flower x={60} y={40} fill="#e8b4b0" />
      <Flower x={48} y={80} fill="#e59c8f" />
      <Flower x={74} y={80} fill="#8c2238" />
      <path d="M50 108l10-5 10 5-2 8-8-5-8 5Z" fill="#6d1f36" />
    </>
  );
}

function Lights() {
  return (
    <>
      <rect width="120" height="150" fill="#1d2746" />
      <path d="M0 112c30-16 60 10 120-4v42H0Z" fill="#141a30" />
      <g stroke="#e8cfa0" strokeWidth="1" fill="none">
        <path d="M0 40c30 26 50-22 120-4M0 76c36 24 66-24 120-2" />
      </g>
      {[
        [10, 47],
        [30, 49],
        [52, 39],
        [76, 31],
        [100, 32],
        [14, 84],
        [36, 85],
        [60, 74],
        [84, 66],
        [108, 70],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="7" fill="#ffd27a" opacity=".22" />
          <circle cx={x} cy={y} r="3" fill="#ffe3a8" />
        </g>
      ))}
      <path d="M34 112h52M42 112v24M78 112v24" stroke="#f3e2c2" strokeWidth="3" />
    </>
  );
}

function Arch() {
  return (
    <>
      <rect width="120" height="150" fill="#a9d3ea" />
      <path d="M0 118c36-9 84-9 120 0v32H0Z" fill="#cbb089" />
      <path d="M30 128V76c0-40 60-40 60 0v52" stroke="#6f8a62" strokeWidth="7" fill="none" />
      <Flower x={34} y={64} fill="#fdf6ee" />
      <Flower x={60} y={46} fill="#e59c8f" />
      <Flower x={86} y={64} fill="#fdf6ee" />
      {[
        [12, 20],
        [30, 34],
        [50, 16],
        [72, 24],
        [96, 14],
        [106, 46],
        [16, 62],
        [60, 88],
        [102, 92],
        [44, 104],
      ].map(([x, y], i) => (
        <rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width="4"
          height="8"
          rx="1"
          fill={["#8c2238", "#fdf6ee", "#f2c14e"][i % 3]}
          transform={`rotate(${i * 47} ${x} ${y})`}
        />
      ))}
    </>
  );
}

export function Scenes() {
  return (
    <div aria-hidden className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
      {[Toast, Bouquet, Lights, Arch].map((Scene, index) => (
        <svg
          key={index}
          viewBox="0 0 120 150"
          preserveAspectRatio="xMidYMid slice"
          className={`aspect-[4/5] w-full rounded-lg ${index === 3 ? "max-sm:hidden" : ""}`}
        >
          <Scene />
        </svg>
      ))}
    </div>
  );
}
