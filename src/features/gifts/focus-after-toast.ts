/** Sonner gives the focus back to the previous element when a toast that held it closes (after its
 * exit animation). An "Annulla" click puts the focus inside the toast, so a focus given right after
 * the undo can be overwritten. `focusAfterToast` focuses now and once more after the toast is gone,
 * unless the person has meanwhile moved into a field or a dialog. */
export const TOAST_CLOSE_MS = 500;

export function focusAfterToast(focus: () => void, isTarget: () => boolean = () => false) {
  focus();
  setTimeout(() => {
    const active = document.activeElement;
    if (isTarget()) return;
    const typing =
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement ||
      !!active?.closest('[role="dialog"], [role="alertdialog"]');
    if (!typing) focus();
  }, TOAST_CLOSE_MS);
}
