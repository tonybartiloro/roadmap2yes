import { play, reducedMotion } from "./motion";

/**
 * A task just ticked leaves its list at once (and the write starts at once). So that the eye can
 * follow: a drawing of its line stays where it was while the check draws itself and fades, and the
 * card keeps its height; then the lines below close the gap. Only decoration, `transform` and
 * `opacity`: the list underneath is already the new one, and takes every tap.
 */

const ROW = '[data-testid="task-row"]';
const TITLE = '[data-testid="task-title"]';
const GROUP = 'section[data-testid^="group-"]';
/** How long the ticked line is shown before the gap closes, and how long the closing takes. */
const SHOWN_MS = 340;
const CLOSE = { duration: 220, easing: "ease-out", fill: "backwards" } as const;

function tops(root: ParentNode, selector: string) {
  return new Map(
    [...root.querySelectorAll(selector)].map((element) => [
      element,
      element.getBoundingClientRect().top,
    ]),
  );
}

/** Moves every element from where it was to where it is, and returns the movements under way. */
function slide(before: Map<Element, number>) {
  const running: Animation[] = [];
  before.forEach((top, element) => {
    if (!element.isConnected) return;
    const delta = top - element.getBoundingClientRect().top;
    if (!delta) return;
    const animation = play(
      element,
      [{ transform: `translateY(${delta}px)` }, { transform: "none" }],
      CLOSE,
    );
    if (animation) running.push(animation);
  });
  return running;
}

/** The ticked line, drawn: a check made of two bars that grow, and the words struck through. */
function drawLine(
  row: DOMRect,
  box: DOMRect,
  title: string,
  titleBox: DOMRect | undefined,
): HTMLElement {
  const line = document.createElement("div");
  line.setAttribute("aria-hidden", "true");
  line.dataset.motionTick = "";
  line.className = "ticked print:hidden";
  line.style.cssText = `left:${row.left + window.scrollX}px;top:${row.top + window.scrollY}px;width:${row.width}px;height:${row.height}px`;
  const check = document.createElement("span");
  check.className = "tick";
  check.style.cssText = `left:${box.left - row.left}px;top:${box.top - row.top}px`;
  check.append(document.createElement("i"), document.createElement("i"));
  line.append(check);
  if (titleBox) {
    // words in an attribute: they are not text of the page, to read or to find
    const words = document.createElement("span");
    words.className = "ticked-words";
    words.dataset.words = title;
    words.style.cssText = `left:${titleBox.left - row.left}px;top:${titleBox.top - row.top}px;width:${titleBox.width}px`;
    line.append(words);
  }
  document.body.appendChild(line);
  // gone by the time the lines under it come up
  const gone = play(line, [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], {
    duration: SHOWN_MS,
    fill: "forwards",
  });
  if (gone) gone.onfinish = gone.oncancel = () => line.remove();
  else line.remove();
  return line;
}

/** Ends the closing still under way: one tick at a time moves the list. */
let finish: (() => void) | null = null;

/** Call before the change; the movement starts when the lists have changed. */
export function tickTask(checkbox: Element) {
  const row = checkbox.closest<HTMLElement>(ROW);
  const list = row?.parentElement;
  const root = row?.closest("[data-motion-page]") ?? document.body;
  if (!row || !list || reducedMotion() || typeof row.animate !== "function") return;
  // before measuring: the lines must be where the list really has them
  finish?.();
  const title = row.querySelector(TITLE);
  const drawing = {
    row: row.getBoundingClientRect(),
    box: checkbox.getBoundingClientRect(),
    title: title?.textContent ?? "",
    titleBox: title?.getBoundingClientRect(),
    height: list.getBoundingClientRect().height,
  };
  const rows = tops(root, ROW);
  const observer = new MutationObserver(() => {
    if (row.isConnected) return;
    observer.disconnect();
    const line = drawLine(drawing.row, drawing.box, drawing.title, drawing.titleBox);
    if (!list.isConnected) return;
    // the card keeps its height while the line is shown, the lines below stay where they were
    list.style.minHeight = `${drawing.height}px`;
    const waiting = [...rows]
      .filter(([other]) => other !== row && other.parentElement === list)
      .flatMap(([other, top]) => {
        const delta = top - other.getBoundingClientRect().top;
        if (!delta) return [];
        // both ends: with one alone it would travel there from the new place
        const held = { transform: `translateY(${delta}px)` };
        const still = play(other, [held, held], {
          duration: SHOWN_MS,
          fill: "forwards",
        });
        return still ? [still] : [];
      });
    const release = () => {
      clearTimeout(timer);
      returned.disconnect();
      waiting.forEach((animation) => animation.cancel());
      list.style.minHeight = "";
      finish = null;
    };
    const stop = () => {
      release();
      line.remove();
    };
    // a line that comes back (the write failed) finds the list as it is
    const returned = new MutationObserver((changes) => {
      if (changes.some((change) => change.addedNodes.length > 0)) stop();
    });
    returned.observe(list, { childList: true });
    const timer = setTimeout(() => {
      const lines = new Map(
        [...list.querySelectorAll(ROW)].map((other) => [other, other.getBoundingClientRect().top]),
      );
      const groups = tops(root, GROUP);
      release();
      // what was below the card comes up with its edge, the lines close the gap
      const closing = [...slide(groups), ...slide(lines)];
      // a new tick in the middle of the closing measures the lines where they really are
      finish = () => closing.forEach((animation) => animation.cancel());
    }, SHOWN_MS);
    finish = stop;
  });
  observer.observe(root, { childList: true, subtree: true });
  finish = () => observer.disconnect();
  setTimeout(() => observer.disconnect(), 1000);
}
