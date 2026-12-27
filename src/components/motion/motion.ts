/**
 * What moves when the address changes. Everything is played with the Web Animations API on the live
 * page, not with view transitions: while a view transition runs the captured elements take no tap
 * (measured in Chromium and WebKit) and the glass is flattened into a picture.
 */

export type PageMove = "fade" | "rise" | "forward" | "back";

export interface Motion {
  /** `column`: only the detail beside a list that stays still (computer). */
  readonly target: "page" | "column";
  readonly move: PageMove;
}

export const PAGE_MS = 200;
export const PANE_MS = 240;

/** Pages of Soldi that have their own frame, not a category beside the list. */
const SOLDI_PAGES = ["costi", "fornitori", "pagamenti"];

/** Addresses that keep a list or an index still from 1024 px. */
function frameOf(path: string): string | null {
  const [section, second, third] = path.split("/").filter(Boolean);
  if (section === "scelte") return "scelte";
  if (section === "budget") {
    if (second === "fornitori") return "fornitori";
    return !third && !SOLDI_PAGES.includes(second ?? "") ? "soldi" : null;
  }
  if (section === "altro") return second ? "altro" : null;
  return section === "guida" ? "guida" : null;
}

const isInside = (path: string, parent: string) => parent !== "/" && path.startsWith(`${parent}/`);

export function pageMotion(from: string, to: string, wide: boolean): Motion | null {
  if (from === to) return null;
  if (wide) {
    const frame = frameOf(from);
    if (frame !== null && frame === frameOf(to)) return { target: "column", move: "fade" };
    return { target: "page", move: "rise" };
  }
  if (isInside(to, from)) return { target: "page", move: "forward" };
  if (isInside(from, to)) return { target: "page", move: "back" };
  return { target: "page", move: "fade" };
}

/**
 * No movement of ours after the browser's own back or forward: when it already showed the step
 * moving (`hasUAVisualTransition`), and on a phone when it cannot say (a swipe would blink).
 */
export const skipsPop = (shownByBrowser: boolean | undefined, wide: boolean): boolean =>
  shownByBrowser ?? !wide;

const START: Record<PageMove, string> = {
  fade: "none",
  rise: "translateY(6px)",
  forward: "translateX(14px)",
  // A page you come back to does not slide: it is where you left it (and the card closes onto it).
  back: "none",
};

export const framesOf = (move: PageMove): Keyframe[] => [
  { opacity: 0, transform: START[move] },
  { opacity: 1, transform: "none" },
];

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The transform that draws `from` with the box of `to` (transform origin: top left). */
export function boxTransform(from: Box, to: Box): string {
  const x = to.left - from.left;
  const y = to.top - from.top;
  return `translate(${x}px, ${y}px) scale(${to.width / from.width}, ${to.height / from.height})`;
}

export const reducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `animate` is missing in old browsers and in tests: then nothing moves. */
export function play(element: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
  if (typeof element.animate !== "function" || reducedMotion()) return null;
  return element.animate(frames, options);
}
