"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { isWideNow } from "@/components/SideColumn";
import {
  boxTransform,
  framesOf,
  PAGE_MS,
  PANE_MS,
  pageMotion,
  play,
  reducedMotion,
  skipsPop,
  type Box,
} from "./motion";

const PAGE = "[data-motion-page]";
/** A link whose card opens into its page (`data-opens`). */
const CARD = "a[data-opens]";

interface Opened {
  readonly list: string;
  readonly detail: string;
  readonly card: Box;
  readonly radius: string;
}

const boxOf = ({ left, top, width, height }: DOMRect): Box => ({ left, top, width, height });

/** The part of the window under the header of the page: where an opened card ends up. */
function pageBox(page: Element): Box {
  const { left, top, width } = page.getBoundingClientRect();
  const start = Math.max(top, 0) + 108;
  return { left, top: start, width, height: Math.max(window.innerHeight - start, 120) };
}

/** A pane of glass behind the content that goes from one box to the other and fades away. */
function pane(from: Box, to: Box, radius: string) {
  if (reducedMotion() || from.width === 0 || to.width === 0) return;
  const large = from.width * from.height > to.width * to.height ? from : to;
  const element = document.createElement("div");
  if (typeof element.animate !== "function") return;
  element.setAttribute("aria-hidden", "true");
  element.dataset.motionPane = "";
  element.style.cssText = `position:fixed;z-index:-1;pointer-events:none;transform-origin:0 0;left:${large.left}px;top:${large.top}px;width:${large.width}px;height:${large.height}px;border-radius:${radius}`;
  element.className = "bg-card shadow-card print:hidden";
  document.body.appendChild(element);
  const move = element.animate(
    [
      { transform: boxTransform(large, from), opacity: 0.8 },
      { opacity: 0.35, offset: 0.4 },
      { transform: boxTransform(large, to), opacity: 0 },
    ],
    { duration: PANE_MS, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "both" },
  );
  move.onfinish = move.oncancel = () => element.remove();
}

/**
 * The movement between the pages of the signed-in area. The bar, the logo row and the background are
 * outside it and stay still; the new content is there at once, so a tap is never lost.
 */
export function PageMotion({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef(pathname);
  /** The card just tapped, until the address follows. */
  const tapped = useRef<Omit<Opened, "list"> | null>(null);
  /** The cards opened and not yet closed, the last one on top. */
  const opened = useRef<Opened[]>([]);

  /** The page the browser itself just stepped to, when we must not move it again. */
  const popped = useRef<string | null>(null);
  // capture: heard before the router's listener, so before the new page is drawn
  useEffect(() => {
    const onPop = (event: PopStateEvent & { hasUAVisualTransition?: boolean }) => {
      popped.current = skipsPop(event.hasUAVisualTransition, isWideNow())
        ? window.location.pathname
        : null;
    };
    window.addEventListener("popstate", onPop, true);
    return () => window.removeEventListener("popstate", onPop, true);
  }, []);

  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = pathname;
    const page = ref.current;
    const motion = pageMotion(from, pathname, isWideNow());
    const still = popped.current === pathname;
    popped.current = null;
    if (!page || !motion) return;
    if (still) {
      // the card it was opened from is closed all the same
      if (opened.current.at(-1)?.detail === from) opened.current.pop();
      return;
    }
    const targets =
      motion.target === "page"
        ? [page]
        : [...page.querySelectorAll("[data-motion-column]")].flatMap((column) =>
            // a box that is not drawn (`contents`) cannot move: what is in it does
            getComputedStyle(column).display === "contents" ? [...column.children] : [column],
          );
    targets.forEach((target) =>
      play(target, framesOf(motion.move), { duration: PAGE_MS, easing: "ease-out" }),
    );

    const card = tapped.current;
    tapped.current = null;
    if (motion.target !== "page") return;
    if (card?.detail === pathname) {
      opened.current.push({ ...card, list: from });
      pane(card.card, pageBox(page), card.radius);
      return;
    }
    const last = opened.current.at(-1);
    if (last?.detail !== from || last.list !== pathname) return;
    opened.current.pop();
    // Two frames: the list is put back where it was left after the first one.
    const start = pageBox(page);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const link = page.querySelector(`${CARD}[href="${last.detail}"]`);
        if (link) pane(start, boxOf(link.getBoundingClientRect()), last.radius);
      }),
    );
  }, [pathname]);

  return (
    <div
      ref={ref}
      data-motion-page=""
      onClickCapture={(event) => {
        const link = (event.target as Element).closest<HTMLAnchorElement>(CARD);
        const detail = link?.getAttribute("href");
        tapped.current =
          link && detail && !isWideNow()
            ? {
                detail,
                card: boxOf(link.getBoundingClientRect()),
                // a row of a list has no corners of its own
                radius: parseFloat(getComputedStyle(link).borderRadius)
                  ? getComputedStyle(link).borderRadius
                  : "20px",
              }
            : null;
      }}
    >
      {children}
    </div>
  );
}

/**
 * Put in a skeleton: when the content takes its place the page comes up softly instead of popping.
 * On a first load the browser swaps the two by itself, before this runs.
 */
export function Arrive() {
  useLayoutEffect(
    () => () => {
      const page = document.querySelector(PAGE);
      if (page) play(page, [{ opacity: 0.35 }, { opacity: 1 }], { duration: 180 });
    },
    [],
  );
  return null;
}
