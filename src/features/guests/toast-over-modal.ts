import type { ExternalToast } from "sonner";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";

/**
 * Options for a toast raised while a modal sheet or dialog stays open (REV-32): the modal makes
 * everything outside it inert, so the toast must opt back in to pointer events or its "Annulla"
 * cannot be clicked. Spread it into `toast(message, { ...toastOverModal, action })`.
 */
export const toastOverModal: ExternalToast = { style: { pointerEvents: "auto" } };

/** The same, with the "Annulla" duration (>= 8 s). */
export const undoToastOverModal: ExternalToast = { ...toastOverModal, duration: UNDO_TOAST_MS };
