/** Sonner gives the focus back to the previous element when a toast that held it closes (after its
 * exit animation). An "Annulla" click puts the focus inside the toast, so a focus given right after
 * the undo can be overwritten. `focusAfterToast` focuses now and once more after the toast is gone,
 * unless the person has meanwhile done something (any key or pointer press): then their focus wins.
 * Sonner 2 has no callback for "closed after an action click", hence the timer. */
export const TOAST_CLOSE_MS = 500;

export function focusAfterToast(
  focus: () => void,
  isTarget: () => boolean = () => false,
): () => void {
  focus();
  let interacted = false;
  const onInteract = () => {
    interacted = true;
  };
  const events = ["keydown", "pointerdown"] as const;
  for (const e of events) document.addEventListener(e, onInteract, true);
  const stop = () => {
    clearTimeout(timer);
    for (const e of events) document.removeEventListener(e, onInteract, true);
  };
  const timer = setTimeout(() => {
    stop();
    if (!interacted && !isTarget()) focus();
  }, TOAST_CLOSE_MS);
  return stop;
}
