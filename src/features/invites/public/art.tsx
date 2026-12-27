import { useId, type ReactNode } from "react";
import styles from "./invite.module.css";

/**
 * Drawings of the still card and of the closed invitation: inline SVG, no file. They recall the scene of the same
 * style and take every colour from the `--inv-*` variables. All decorative: `aria-hidden` on each one.
 */

const v = (name: string) => `var(--inv-${name})`;
/** Same text on server and browser. */
const n = (value: number) => Number(value.toFixed(2));

function Art({ box, className, children }: { box: string; className?: string | undefined; children: ReactNode }) {
  return (
    <svg viewBox={box} className={className ?? styles.art} aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/* ---- Ceralacca, Nero e oro: envelope, seal ---- */

/** An uneven round of wax. */
const WAX = (() => {
  const points = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    const r = 45 + 2.6 * Math.sin(3 * a + 1) + 1.7 * Math.sin(7 * a + 2);
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)] as const;
  });
  const middle = (i: number) => {
    const [a, b] = [points[i % 28]!, points[(i + 1) % 28]!];
    return `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
  };
  return `M${middle(27)}${points.map((p, i) => `Q${n(p[0])} ${n(p[1])} ${middle(i)}`).join("")}Z`;
})();

export function Seal({ mark, metal }: { mark: string; metal: boolean }) {
  return (
    <Art box="0 0 100 100" className={styles.seal}>
      <SealShape mark={mark} metal={metal} />
    </Art>
  );
}

/** The wax with its initials, in a 100×100 box. */
export function SealShape({ mark, metal }: { mark: string; metal: boolean }) {
  const id = useId();
  return (
    <>
      <defs>
        <radialGradient id={id} cx="0.36" cy="0.3" r="0.85">
          <stop offset="0" stopColor="#fff" stopOpacity={metal ? 0.55 : 0.3} />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.38" />
        </radialGradient>
      </defs>
      <path d={WAX} fill={v("seal")} />
      <path d={WAX} fill={`url(#${id})`} />
      <circle cx="50" cy="50" r="33" fill="#000" fillOpacity="0.1" stroke="#000" strokeOpacity="0.3" strokeWidth="1.6" />
      <circle cx="50" cy="51.3" r="33" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="1" />
      <text x="50" y="59.5" textAnchor="middle" className={styles.mark} fill={metal ? "#3a2308" : "#fff"} fillOpacity="0.82">
        {mark}
      </text>
    </>
  );
}

/** Outline of the wax, also for who clips to it. */
export const WAX_OUTLINE = WAX;

/** Folds of the closed envelope: the flap on top, the two sides below. */
export function Flap() {
  return (
    <svg viewBox="0 0 100 44" preserveAspectRatio="none" className={styles.flap} aria-hidden="true" focusable="false">
      <path d="M0 0L47 40Q50 42.5 53 40L100 0Z" fill={v("lift")} />
      <path d="M0 0L47 40Q50 42.5 53 40L100 0" fill="none" stroke={v("edge")} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const PETALS = [
  [38, 40, 1.1, 30], [92, 22, 0.8, -50], [150, 46, 0.7, 80], [262, 28, 0.9, 20], [330, 44, 1.15, -35], [372, 18, 0.8, 65],
  [18, 78, 0.7, 10], [388, 80, 0.75, -10],
] as const;

/** Rose petals on the table. */
export function Petals({ low = false }: { low?: boolean }) {
  return (
    <Art box="0 0 400 100" className={styles.scatter}>
      {PETALS.map(([x, y, size, turn], i) => (
        <g key={x} transform={`translate(${low ? 400 - x : x} ${low ? 100 - y : y}) rotate(${turn}) scale(${size})`}>
          <path d="M2 -13C15 -10 15 7 3 17C-10 10 -13 -7 2 -13Z" fill="#000" fillOpacity="0.16" transform="translate(5 7)" />
          <path d="M0 -15C13 -12 13 5 1 15C-12 8 -15 -9 0 -15Z" fill={i % 3 === 1 ? v("bg") : v("seal")} />
          <path d="M0 -11C5 -4 5 4 1 12" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="1.2" />
        </g>
      ))}
    </Art>
  );
}

/** Flakes of gold leaf. */
export function GoldLeaf({ low = false }: { low?: boolean }) {
  return (
    <Art box="0 0 400 100" className={styles.scatter}>
      {Array.from({ length: 34 }, (_, i) => {
        const x = n(400 * ((i * 0.7549 + 0.13) % 1));
        const y = n(96 * ((i * 0.5698 + 0.41) % 1));
        const size = 1.6 + ((i * 7) % 5) * 0.85;
        return (
          <path
            key={i}
            d="M0 -1L0.9 -0.3L0.6 0.8L-0.5 1L-1 0.1Z"
            transform={`translate(${low ? 400 - x : x} ${low ? 100 - y : y}) rotate(${(i * 53) % 360}) scale(${n(size)})`}
            fill={v("seal")}
            fillOpacity={0.45 + ((i * 3) % 5) * 0.13}
          />
        );
      })}
    </Art>
  );
}

/** Stepped corners of the party card. */
export function DecoCorners() {
  const corner = "M0.5 34V10.5H10.5V0.5H34M5 34V15H15V5H34";
  // same unit as the frame of `.paper`: 34 units = 10cqw
  return (
    <>
      {(["tl", "tr", "bl", "br"] as const).map((at) => (
        <svg key={at} viewBox="0 0 34 34" className={styles.corner} data-at={at} aria-hidden="true" focusable="false">
          <path d={corner} fill="none" stroke={v("edge")} strokeWidth="1" />
        </svg>
      ))}
    </>
  );
}

/* ---- Fioritura ---- */

/** Petals, distance from the heart, half length: from the outside in. */
export const RINGS = [[7, 31, 23], [6, 23, 20], [5, 14, 17], [3, 7, 11]] as const;

/** One petal of a ring, pointing right. */
export const petalPath = (far: number, size: number) =>
  `M${n(far - size)} 0C${n(far - size * 0.6)} ${n(-size * 1.5)} ${n(far + size * 0.62)} ${n(-size * 1.35)} ${n(far + size * 0.86)} ${n(-size * 0.3)}Q${n(far + size * 0.92)} 0 ${n(far + size * 0.84)} ${n(size * 0.36)}C${n(far + size * 0.6)} ${n(size * 1.3)} ${n(far - size * 0.6)} ${n(size * 1.45)} ${n(far - size)} 0Z`;
export const petalTurn = (i: number, count: number, ring: number) => n((i * 360) / count + ring * 31);

function RoseSymbol({ id, light, line, heart }: { id: string; light: string; line: string; heart: string }) {
  return (
    <symbol id={id} viewBox="-56 -56 112 112" overflow="visible">
      <radialGradient id={`${id}g`}>
        <stop offset="0" stopColor={heart} stopOpacity="0.95" />
        <stop offset="0.45" stopColor={heart} stopOpacity="0.4" />
        <stop offset="1" stopColor={heart} stopOpacity="0" />
      </radialGradient>
      {RINGS.map(([count, far, size], ring) =>
        Array.from({ length: count }, (_, i) => (
          <path
            key={`${ring}-${i}`}
            d={petalPath(far, size)}
            transform={`rotate(${petalTurn(i, count, ring)})`}
            fill={light}
            stroke={line}
            strokeOpacity="0.55"
            strokeWidth="1"
          />
        )),
      )}
      <circle r="42" fill={`url(#${id}g)`} />
      <circle r="4" fill={heart} />
    </symbol>
  );
}

type Kind = "a" | "b" | "c";
const ROSES: readonly (readonly [number, number, number, Kind])[] = [
  [394, 104, 25, "a"], [6, 112, 24, "c"], [388, 62, 32, "c"], [12, 70, 31, "a"], [132, 10, 29, "a"], [246, 6, 30, "c"],
  [190, -4, 28, "b"], [76, 12, 37, "c"], [302, 10, 38, "b"], [24, 20, 45, "b"], [366, 14, 47, "a"],
];
const LEAVES: readonly (readonly [number, number, number, number])[] = [
  [48, 52, 62, 1], [104, 34, 40, 0.8], [160, 24, 65, 0.7], [216, 20, 100, 0.75], [270, 32, 120, 0.8], [330, 48, 95, 1],
  [24, 100, 20, 0.8], [372, 92, 160, 0.8], [18, 130, 75, 0.8], [386, 122, 110, 0.8], [350, 62, 135, 0.8], [40, 74, 30, 0.8],
];

/** A garland along the top edge; `low` = the one along the bottom. */
export function Garland({ low = false }: { low?: boolean }) {
  const id = useId();
  return (
    <Art box={low ? "0 0 400 188" : "0 0 400 150"} className={low ? styles.garlandLow : styles.garland}>
      <defs>
        <RoseSymbol id={`${id}a`} light={v("soft")} line={v("edge")} heart={v("edge")} />
        <RoseSymbol id={`${id}b`} light={v("edge")} line={v("deep")} heart={v("deep")} />
        <RoseSymbol id={`${id}c`} light={v("pale")} line={v("edge")} heart={v("soft")} />
      </defs>
      <g transform={low ? "matrix(-1 0 0 -1 400 150)" : undefined}>
        {LEAVES.map(([x, y, turn, size]) => (
          <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
            <path d="M-8 0C8 -17 30 -14 42 0C30 14 8 17 -8 0Z" fill={v("leaf")} />
            <path d="M-6 0H38" stroke={v("bg")} strokeOpacity="0.45" strokeWidth="1" />
          </g>
        ))}
        {ROSES.map(([x, y, r, kind]) => (
          <use key={`${x}-${y}`} href={`#${id}${kind}`} x={x - r} y={y - r} width={r * 2} height={r * 2} />
        ))}
      </g>
    </Art>
  );
}

/** The one large rose of the closed invitation. */
export function Rose() {
  const id = useId();
  return (
    <Art box="-66 -60 136 134">
      <defs>
        <RoseSymbol id={id} light={v("soft")} line={v("edge")} heart={v("edge")} />
      </defs>
      <ellipse cx="14" cy="16" rx="48" ry="46" fill={v("ink")} fillOpacity="0.14" />
      <use href={`#${id}`} x="-54" y="-54" width="108" height="108" />
    </Art>
  );
}

/* ---- Fedi ---- */

/** Class names that set the rings in motion (the loading). The first ring is the left one. */
export type RingMotion = Readonly<{
  className: string | undefined;
  left: string | undefined;
  right: string | undefined;
  stones: string | undefined;
  glint: string | undefined;
}>;

/** Two rings: side by side when closed, linked when open. */
export function WeddingRings({ linked, motion }: { linked: boolean; motion?: RingMotion }) {
  const id = useId();
  const [left, right] = linked ? [78, 124] : [58, 144];
  const ring = (cx: number, paint: string) => (
    <>
      <circle cx={cx} cy="58" r="38" fill="none" stroke={`url(#${id}${paint})`} strokeWidth="8.5" />
      <circle cx={cx} cy="58" r="41.6" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="0.8" />
      <circle cx={cx} cy="58" r="34.2" fill="none" stroke="#000" strokeOpacity="0.25" strokeWidth="0.8" />
      {motion ? (
        <circle cx={cx} cy="58" r="38" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="2.6" strokeLinecap="round" pathLength="100" strokeDasharray="7 93" className={motion.glint} />
      ) : null}
    </>
  );
  const metal = (paint: string, base: string) => (
    <linearGradient id={`${id}${paint}`} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor={base} />
      <stop offset="0.28" stopColor="#fff" stopOpacity="0.9" />
      <stop offset="0.5" stopColor={base} />
      <stop offset="0.75" stopColor={paint === "g" ? "#7a4d14" : "#77726d"} />
      <stop offset="1" stopColor={base} />
    </linearGradient>
  );
  /** In a group of its own only when it moves: the card's markup stays as it is. */
  const moved = (className: string | undefined, children: ReactNode) => (motion ? <g className={className}>{children}</g> : children);
  return (
    <Art box="0 0 202 116" className={motion?.className}>
      <defs>
        {metal("g", v("seal"))}
        {metal("s", v("silver"))}
        <clipPath id={`${id}c`}>
          <rect x="84" y="6" width="34" height="50" />
        </clipPath>
      </defs>
      <g fill="none" stroke={v("ink")} strokeOpacity="0.13" strokeWidth="8" transform="translate(9 10)">
        <circle cx={left} cy="58" r="38" className={motion?.left} />
        <circle cx={right} cy="58" r="38" className={motion?.right} />
      </g>
      {moved(motion?.left, ring(left, "g"))}
      {moved(
        motion?.right,
        <>
          {ring(right, "s")}
          {/* small stones all around the second ring */}
          <circle cx={right} cy="58" r="38" fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="3.4" strokeDasharray="0.1 5.2" strokeLinecap="round" className={motion?.stones} />
        </>,
      )}
      {/* the first ring passes over the second on the upper crossing only: they are linked */}
      {linked ? <g clipPath={`url(#${id}c)`}>{moved(motion?.left, ring(left, "g"))}</g> : null}
    </Art>
  );
}

/* ---- Champagne ---- */

export function Coupe({ at, turn }: { at: number; turn: number }) {
  return (
    <g transform={`translate(${at} 96) rotate(${turn}) translate(-60 -84)`}>
      <path d="M57.6 84C58.6 110 58.6 140 56 160H64C61.4 140 61.4 110 62.4 84Z" fill="#fff" fillOpacity="0.32" />
      <ellipse cx="60" cy="163" rx="33" ry="5.5" fill="#fff" fillOpacity="0.24" stroke="#fff" strokeOpacity="0.5" strokeWidth="0.9" />
      <path d="M13.5 46C20 72 42 82.5 60 82.5C78 82.5 100 72 106.5 46Z" fill={v("accent")} fillOpacity="0.8" />
      <ellipse cx="60" cy="46" rx="46.5" ry="5.6" fill={v("ink")} fillOpacity="0.75" />
      {[[34, 60], [46, 68], [58, 58], [70, 72], [82, 60], [52, 76], [66, 64], [90, 54]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="1.1" fill="#fff" fillOpacity="0.85" />
      ))}
      <path d="M10 30C14 70 40 85 60 85C80 85 106 70 110 30" fill="#fff" fillOpacity="0.07" stroke="#fff" strokeOpacity="0.6" strokeWidth="1.3" />
      <ellipse cx="60" cy="30" rx="50" ry="6.6" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.1" />
      <path d="M20 42C24 58 32 68 42 74" fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="2.4" strokeLinecap="round" />
    </g>
  );
}

const SPARKS = [[200, 26], [186, 14], [214, 12], [174, 28], [228, 27], [200, 4], [160, 10], [241, 8], [190, 36], [212, 38]] as const;

/** Two coupes: apart when closed, at the toast when open. */
export function Toast({ clink }: { clink: boolean }) {
  return (
    <Art box="0 0 400 184">
      {clink ? (
        <>
          <Coupe at={138.4} turn={14} />
          <Coupe at={261.6} turn={-14} />
          {SPARKS.map(([x, y], i) => (
            <circle key={x} cx={x} cy={y} r={1.2 + (i % 3) * 0.7} fill={v("accent")} />
          ))}
        </>
      ) : (
        <>
          <Coupe at={100} turn={0} />
          <Coupe at={300} turn={0} />
        </>
      )}
    </Art>
  );
}

/** Soft lights out of focus and bubbles, along the edges. */
export function Bubbles() {
  return (
    <>
      <Art box="0 0 400 200" className={styles.bubblesTop}>
        {[[30, 40, 26], [84, 12, 18], [372, 30, 30], [318, 10, 16], [392, 110, 20], [8, 128, 22]].map(([x, y, r]) => (
          <circle key={x} cx={x} cy={y} r={r} fill={v("accent")} fillOpacity="0.13" stroke={v("accent")} strokeOpacity="0.16" />
        ))}
      </Art>
      <Art box="0 0 400 200" className={styles.bubblesLow}>
        {Array.from({ length: 26 }, (_, i) => {
          const x = i % 2 ? 400 - ((i * 37) % 62) : (i * 29) % 62;
          return (
            <circle key={i} cx={x} cy={(i * 71) % 196} r={1.6 + (i % 4) * 1.5} fill="#fff" fillOpacity="0.06" stroke={v("ink")} strokeOpacity="0.5" strokeWidth="0.8" />
          );
        })}
      </Art>
    </>
  );
}

/* ---- Luci in giardino ---- */

const STRINGS = [[-10, 10, 40, 410, 22, 11], [-10, 44, 62, 410, 8, 12], [-10, 62, 98, 410, 58, 13]] as const;

/** Strings of bulbs along the top. `lit` = every how many a bulb is on. */
export function LightStrings({ lit }: { lit: 1 | 3 }) {
  const id = useId();
  return (
    <Art box="0 0 400 110" className={styles.strings}>
      <defs>
        <radialGradient id={id}>
          <stop offset="0" stopColor={v("accent")} stopOpacity="0.75" />
          <stop offset="1" stopColor={v("accent")} stopOpacity="0" />
        </radialGradient>
      </defs>
      {STRINGS.map(([x0, y0, low, x1, y1, count], s) => (
        <g key={low}>
          <path d={`M${x0} ${y0}Q200 ${low * 2 - (y0 + y1) / 2} ${x1} ${y1}`} fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="1.2" />
          {Array.from({ length: count }, (_, i) => {
            const t = (i + 0.5) / count;
            const x = n((1 - t) ** 2 * x0 + 2 * t * (1 - t) * 200 + t * t * x1);
            const y = n((1 - t) ** 2 * y0 + 2 * t * (1 - t) * (low * 2 - (y0 + y1) / 2) + t * t * y1 + 4);
            const on = (i + s) % lit === 0;
            return (
              <g key={i}>
                {on ? <circle cx={x} cy={y} r="11" fill={`url(#${id})`} /> : null}
                <circle cx={x} cy={y} r="2.7" fill={on ? v("ink") : v("edge")} />
              </g>
            );
          })}
        </g>
      ))}
    </Art>
  );
}

const CYPRESSES = [[14, 1.12], [48, 0.84], [80, 0.6], [386, 1.08], [352, 0.82], [321, 0.58]] as const;

/** Cypresses and the villa with its windows lit, along the bottom. */
export function Garden() {
  return (
    <Art box="0 0 400 170" className={styles.garden}>
      <path d="M0 132C60 118 120 126 200 122C280 118 340 126 400 116V170H0Z" fill={v("ground")} fillOpacity="0.55" />
      <path d="M118 150V100H164V82L200 68L236 82V100H282V150Z" fill={v("ground")} />
      {[130, 144, 184, 200, 216, 256, 270].map((x) => (
        <path key={x} d={`M${x - 4} 139V120A4 4 0 0 1 ${x + 4} 120V139Z`} fill={v("ink")} fillOpacity="0.92" />
      ))}
      {CYPRESSES.map(([x, size]) => (
        <path key={x} d="M0 0C-15 -28 -15 -92 0 -146C15 -92 15 -28 0 0Z" transform={`translate(${x} 156) scale(${size})`} fill={v("ground")} />
      ))}
      <rect y="148" width="400" height="24" fill={v("ground")} />
      {[[60, 158], [120, 164], [300, 160], [344, 166], [232, 163]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="1.6" fill={v("accent")} />
      ))}
    </Art>
  );
}
