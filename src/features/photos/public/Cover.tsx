import type { CSSProperties, ReactNode } from "react";
import { coupleMark, resolveStyle } from "@/domain/invites";
import { mix, toneCssVariables } from "@/features/invites/public/tones";
import styles from "./cover.module.css";

export type CoverLook = {
  style: string | null;
  palette: number | null;
  names: string[];
  /** "12 giugno 2027", or null. */
  date: string | null;
};

function variables({ style, palette }: CoverLook): CSSProperties {
  const look = resolveStyle("wedding", style, palette);
  return {
    ...toneCssVariables(look.style.id, look.def.colors),
    "--inv-shine": mix(look.def.colors.seal, "#ffffff", 0.22),
  } as CSSProperties;
}

function Sprig({ className }: { className: string }) {
  return (
    <svg className={`${styles["sprig"]} ${className}`} viewBox="0 0 86 86" aria-hidden="true">
      <path
        d="M6 82C10 48 30 22 72 10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <g fill="currentColor" opacity=".6">
        {[
          [14, 58, -60],
          [24, 46, 20],
          [30, 33, -50],
          [45, 27, 30],
          [52, 17, -30],
          [68, 14, 35],
        ].map(([x, y, turn]) => (
          <ellipse key={x} cx={x} cy={y} rx="8" ry="3.4" transform={`rotate(${turn} ${x} ${y})`} />
        ))}
      </g>
    </svg>
  );
}

function Seal({ names, className }: { names: string[]; className: string }) {
  const mark = coupleMark(names);
  if (!mark) return null;
  return (
    <span className={`font-heading ${styles["seal"]} ${className}`} aria-hidden="true">
      {mark}
    </span>
  );
}

const title = (names: string[]) => names.join(" e ") || "Il nostro matrimonio";

/** The tall cover: first visit, and when nothing can be uploaded. */
export function Cover(look: CoverLook) {
  return (
    <header className={`${styles["cover"]} px-8 py-7 text-center`} style={variables(look)}>
      <Sprig className={styles["top"]!} />
      <Sprig className={styles["bottom"]!} />
      <div className="relative flex flex-col items-center">
        <Seal names={look.names} className="mb-3 size-16 text-2xl" />
        <h1 className={`font-heading text-[2.25rem] leading-10 break-words ${styles["title"]}`}>
          {title(look.names)}
        </h1>
        {look.date ? <p className="mt-1">{look.date}</p> : null}
      </div>
    </header>
  );
}

/** The low cover above the uploads: one row on a phone, a wide band on a computer. */
export function CoverBar({
  info,
  action,
  ...look
}: CoverLook & { info: ReactNode; action: ReactNode }) {
  return (
    <header
      className={`${styles["cover"]} px-5 py-5 max-[359px]:px-4 lg:px-20 lg:py-8`}
      style={variables(look)}
    >
      <Sprig className={`hidden lg:block ${styles["top"]}`} />
      <Sprig className={`hidden lg:block ${styles["bottom"]}`} />
      <div className="relative flex items-center gap-3 lg:gap-6">
        {/* The wrapper hides it: the seal sets its own display. */}
        <span className="flex-none max-[359px]:hidden">
          <Seal names={look.names} className="size-12 text-lg lg:size-24 lg:text-4xl" />
        </span>
        <div className="min-w-0 flex-1">
          <h1
            className={`font-heading text-2xl leading-7 break-words lg:text-5xl lg:leading-[3.25rem] ${styles["title"]}`}
          >
            {title(look.names)}
          </h1>
          {look.date ? <p className="text-base lg:mt-1 lg:text-lg">{look.date}</p> : null}
        </div>
        <div className="flex-none lg:hidden">{info}</div>
        {action ? <div className="hidden flex-none lg:block">{action}</div> : null}
      </div>
    </header>
  );
}

export const coverActionClass = styles["action"]!;
