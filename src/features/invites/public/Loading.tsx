import { useId, type CSSProperties } from "react";
import { coupleMark, type InviteContent, type StyleId } from "@/domain/invites";
import { inviteFontClassName } from "../fonts";
import { Coupe, RINGS, SealShape, WAX_OUTLINE, WeddingRings, petalPath, petalTurn } from "./art";
import { loadingLine } from "./line";
import { loadingInk, toneCssVariables } from "./tones";
import styles from "./loading.module.css";

/**
 * The themed loading shown while the animation comes (FEAT-2026-039): one small drawing per style, moving by CSS
 * only, and one line. It fills the box it is in and is centred there. The drawings are silent: who listens hears the
 * line once, from the layer. Never shown with reduced motion.
 */

const v = (name: string) => `var(--inv-${name})`;
const late = (seconds: number): CSSProperties => ({ animationDelay: `${seconds.toFixed(2)}s` });

function Wax({ mark }: { mark: string }) {
  const id = useId();
  return (
    <svg viewBox="-76 -76 152 152" className={styles.wax} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`${id}c`}>
          <path d={WAX_OUTLINE} />
        </clipPath>
        <linearGradient id={`${id}l`}>
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* the ring of wax that forms, on a faint one that stays */}
      <circle r="66" fill="none" stroke={v("accent")} strokeOpacity="0.2" strokeWidth="1.2" />
      <circle r="66" fill="none" stroke={v("accent")} strokeWidth="2.4" strokeLinecap="round" pathLength="1" strokeDasharray="1 1" transform="rotate(-90)" className={styles.ring} />
      <circle r="72.5" fill="none" stroke={v("accent")} strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="0.1 9.39" className={styles.beads} />
      <g transform="translate(-55 -55) scale(1.1)">
        <SealShape mark={mark} metal={false} />
        <g clipPath={`url(#${id}c)`}>
          <g className={styles.shine}>
            <rect x="34" y="-40" width="32" height="180" fill={`url(#${id}l)`} transform="rotate(28 50 50)" />
          </g>
        </g>
      </g>
    </svg>
  );
}

function Rings() {
  return (
    <WeddingRings
      linked
      motion={{ className: styles.rings, left: styles.fromLeft, right: styles.fromRight, stones: styles.stones, glint: styles.glint }}
    />
  );
}

const PETALS = RINGS.flatMap(([count, far, size], ring) =>
  Array.from({ length: count }, (_, i) => ({ d: petalPath(far, size), turn: petalTurn(i, count, ring), ring, key: `${ring}-${i}` })),
);

/** The petals open one by one, from the heart outwards. */
function Bloom() {
  const id = useId();
  return (
    <svg viewBox="-66 -66 132 132" className={styles.bloom} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id}>
          <stop offset="0" stopColor={v("edge")} stopOpacity="0.95" />
          <stop offset="0.45" stopColor={v("edge")} stopOpacity="0.4" />
          <stop offset="1" stopColor={v("edge")} stopOpacity="0" />
        </radialGradient>
      </defs>
      {[20, 140, 262].map((turn) => (
        <g key={turn} transform={`rotate(${turn})`}>
          <path d="M30 0C42 -15 56 -12 65 0C56 12 42 15 30 0Z" fill={v("leaf")} className={styles.leaf} />
        </g>
      ))}
      <g className={styles.turning}>
        {/* drawn outside in, so that the inner petals lie on top; opened inside out */}
        {PETALS.map((petal, i) => (
          <g key={petal.key} transform={`rotate(${petal.turn})`}>
            <path d={petal.d} fill={v("soft")} stroke={v("edge")} strokeOpacity="0.6" strokeWidth="1" className={styles.petal} style={late((PETALS.length - 1 - i) * 0.07 - 0.45)} />
          </g>
        ))}
        <circle r="30" fill={`url(#${id})`} className={styles.heart} />
        <circle r="4" fill={v("edge")} />
      </g>
    </svg>
  );
}

/** Bubbles above the glass, then in the wine: x, y, radius, delay. */
const RISING = [
  [46, 36, 3.8, 0], [72, 34, 2.8, 0.45], [60, 30, 5, 0.9], [34, 38, 2.4, 1.35], [85, 37, 3.4, 1.8], [55, 38, 2.2, 2.1],
] as const;
const IN_WINE = [[46, 88, 1.3, 0.2], [62, 90, 1.7, 0.8], [76, 86, 1.1, 1.3], [54, 91, 1, 1.7]] as const;

function Glass() {
  return (
    <svg viewBox="0 -26 120 210" className={styles.glass} aria-hidden="true" focusable="false">
      <Coupe at={60} turn={0} />
      {IN_WINE.map(([x, y, r, wait]) => (
        <circle key={x} cx={x} cy={y} r={r} fill="#fff" fillOpacity="0.9" className={styles.fizz} style={late(wait - 2)} />
      ))}
      {RISING.map(([x, y, r, wait]) => (
        <circle key={x} cx={x} cy={y} r={r} fill={v("accent")} fillOpacity="0.28" stroke={v("accent")} strokeWidth="0.9" className={styles.bubble} style={late(wait - 2.4)} />
      ))}
    </svg>
  );
}

/** Two strings of bulbs: left end, sag, right end, how many. */
const STRINGS = [
  { y0: 14, sag: 74, y1: 30, count: 8 },
  { y0: 66, sag: 122, y1: 58, count: 9 },
] as const;

function Bulbs() {
  const id = useId();
  const n = (value: number) => Number(value.toFixed(2));
  return (
    <svg viewBox="0 0 220 122" className={styles.bulbs} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id}>
          <stop offset="0" stopColor={v("accent")} stopOpacity="0.85" />
          <stop offset="0.45" stopColor={v("accent")} stopOpacity="0.3" />
          <stop offset="1" stopColor={v("accent")} stopOpacity="0" />
        </radialGradient>
      </defs>
      {STRINGS.map(({ y0, sag, y1, count }, s) => (
        <g key={y0}>
          <path d={`M4 ${y0}Q110 ${sag} 216 ${y1}`} fill="none" stroke={v("ink")} strokeOpacity="0.45" strokeWidth="1" />
          {Array.from({ length: count }, (_, i) => {
            const t = (i + 0.5) / count;
            const x = n(4 + 212 * t);
            const y = n((1 - t) ** 2 * y0 + 2 * t * (1 - t) * sag + t * t * y1);
            const wait = late((s * STRINGS[0].count + i) * 0.11 - 0.5);
            return (
              <g key={i} transform={`translate(${x} ${y})`}>
                <circle cy="9" r="13" fill={`url(#${id})`} className={styles.glow} style={wait} />
                <path d="M-2 0H2V3.5H-2Z" fill={v("ink")} fillOpacity="0.6" />
                <circle cy="7.6" r="4.4" fill={v("edge")} />
                <circle cy="7.6" r="4.4" fill={v("accent")} className={styles.glow} style={wait} />
                <circle cx="-1.4" cy="6.2" r="1.2" fill="#fff" className={styles.glow} style={wait} />
              </g>
            );
          })}
        </g>
      ))}
    </svg>
  );
}

/** Stepped corners, as the card of the style. */
const FRAME = "M32 6H148V18H162V32H174V148H162V162H148V174H32V162H18V148H6V32H18V18H32Z";
const INNER = "M37 14H143V25H155V37H166V143H155V155H143V166H37V155H25V143H14V37H25V25H37Z";

function GoldLine({ mark }: { mark: string }) {
  const gold = v("seal");
  const line = { fill: "none", stroke: gold, strokeLinecap: "square", pathLength: 1, strokeDasharray: "1 1" } as const;
  return (
    <svg viewBox="0 0 180 180" className={styles.gold} aria-hidden="true" focusable="false">
      <path d={FRAME} fill="none" stroke={gold} strokeOpacity="0.2" strokeWidth="1.4" />
      <path d={INNER} fill="none" stroke={gold} strokeOpacity="0.14" strokeWidth="1" />
      <path d={FRAME} {...line} strokeWidth="1.6" className={styles.draw} />
      <path d={INNER} {...line} strokeWidth="1" className={styles.draw} style={late(-0.25)} />
      <text x="90" y="105" textAnchor="middle" className={styles.initials} fill={gold} stroke={gold}>
        {mark}
      </text>
    </svg>
  );
}

function Drawing({ style, mark }: { style: StyleId; mark: string }) {
  switch (style) {
    case "ceralacca":
      return <Wax mark={mark} />;
    case "fedi":
      return <Rings />;
    case "fioritura":
      return <Bloom />;
    case "champagne":
      return <Glass />;
    case "luci":
      return <Bulbs />;
    case "nero-oro":
      return <GoldLine mark={mark} />;
  }
}

export function Loading({ content }: { content: InviteContent }) {
  return (
    <div className={`${inviteFontClassName} ${styles.loading}`} style={{ ...toneCssVariables(content.style, content.colors), "--inv-line": loadingInk(content.style, content.colors) } as CSSProperties} data-part="loading">
      <div className={styles.group}>
        <Drawing style={content.style} mark={coupleMark(content.couple)} />
        {/* the layer says it to who listens: not twice */}
        <p className={styles.line} aria-hidden="true">
          {loadingLine(content)}
        </p>
      </div>
    </div>
  );
}
