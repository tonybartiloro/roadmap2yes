"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { readAgain } from "@/components/lost-write";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { markPresenceAction, restoreResponsesAction } from "./actions";
import { restoreChunks, restoreItemsOf, type MarkChanged, type PresenceStatus } from "./view";

/** Same size as the server's batch (`PRESENCE_BATCH`): one RPC per call, progress between calls. */
export const MARK_BATCH = 1000;

/** Module level on purpose: a remount must not reuse the id of a toast that was just dismissed. */
let toastSeq = 0;

export interface MarkProgress {
  done: number;
  total: number;
}

const UNKNOWN = "Non so se l'ultimo gruppo è stato salvato. Ricarica la pagina e controlla.";

const label = (status: PresenceStatus | null) =>
  status === "yes" ? "Sì" : status === "no" ? "No" : "in attesa";

function people(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/** AC17: bulk actions leave the spouses out and say how many ("5 sposi saltati", "1 sposo saltato"). */
export const spousesSkippedText = (n: number): string =>
  n === 1 ? "1 sposo saltato" : `${n} sposi saltati`;

/** Everybody in the selection is a spouse: nothing to do (design "Azioni di massa"). */
export const ONLY_SPOUSES = "Gli sposi non si possono includere: nessuna modifica.";

/** The toast after a run: the true outcome (what changed, what was left alone). */
export function markOutcomeText(
  status: PresenceStatus | null,
  all: { changed: number; unchanged: number; skipped: number; skippedSpouses?: number },
): string {
  // `skipped` counts the spouses too: they are told apart, so "non c'erano più" stays true.
  const spouses = all.skippedSpouses ?? 0;
  const out = { ...all, skipped: all.skipped - spouses };
  const head =
    status === null
      ? `Tolta la risposta a ${people(out.changed, "persona", "persone")}.`
      : `${out.changed === 1 ? "1 persona segnata" : `${out.changed} persone segnate`} ${label(status)}.`;
  const same =
    out.unchanged > 0
      ? out.unchanged === 1
        ? ` 1 era già ${label(status)}, non toccata.`
        : ` ${out.unchanged} erano già ${label(status)}, non toccate.`
      : "";
  const gone =
    out.skipped > 0
      ? out.skipped === 1
        ? " 1 persona non c'era più, non toccata."
        : ` ${out.skipped} persone non c'erano più, non toccate.`
      : "";
  return head + same + gone + (spouses > 0 ? ` ${spousesSkippedText(spouses)}.` : "");
}

export function undoneText(restored: number, allLeft: number, leftSpouses = 0): string {
  const left = allLeft - leftSpouses;
  const head =
    restored === 0
      ? "Nessuna persona ripristinata."
      : restored === 1
        ? "Ripristinata 1 persona."
        : `Ripristinate ${restored} persone.`;
  const rest =
    left === 0
      ? ""
      : left === 1
        ? " 1 è cambiata nel frattempo e non è stata toccata."
        : ` ${left} sono cambiate nel frattempo e non sono state toccate.`;
  return head + rest + (leftSpouses > 0 ? ` ${spousesSkippedText(leftSpouses)}.` : "");
}

/**
 * "Segna presenza" from the client (DES-90, PO-1): the people go to the server in batches of 1000
 * so `progress` can say "N di M"; the result is a toast with "Annulla" (>= 10 s) that restores in
 * chunks (`restoreChunks`), says "Ripristino…" while it runs and STOPS at the first chunk that
 * fails, telling how many came back. One `router.refresh()` at the end of each run.
 */
export function usePresenceActions() {
  const router = useRouter();
  const [progress, setProgress] = useState<MarkProgress | null>(null);
  const running = useRef(false);

  /** After a call with no answer the page is read again only once the app answers (REV-1). */
  function reread(lost: boolean) {
    if (lost) readAgain(() => router.refresh());
    else router.refresh();
  }

  function undoToast(message: string, changed: readonly MarkChanged[]) {
    const items = restoreItemsOf(changed);
    const id = `presence-undo-${(toastSeq += 1)}`;
    let undoing = false;

    async function undo() {
      if (undoing) return;
      undoing = true;
      toast(message, {
        id,
        duration: Infinity,
        action: { label: "Ripristino…", onClick: (event) => event.preventDefault() },
      });
      let restored = 0;
      let left = 0;
      let leftSpouses = 0;
      let failed = false;
      let lost = false;
      for (const chunk of restoreChunks(items)) {
        try {
          const result = await restoreResponsesAction({ items: chunk });
          if (!result.ok) {
            failed = true;
            break;
          }
          restored += result.data.restored;
          left += result.data.left;
          leftSpouses += result.data.leftSpouses ?? 0;
        } catch {
          failed = true;
          lost = true;
          break;
        }
      }
      toast.dismiss(id);
      if (failed) {
        toast.error(
          `Annulla non completato: ${restored} ripristinate, ${items.length - restored} no. Ricarica la pagina e controlla.`,
        );
      } else {
        toast(undoneText(restored, left, leftSpouses));
      }
      reread(lost);
    }

    toast(message, {
      id,
      duration: UNDO_TOAST_MS,
      action: {
        label: "Annulla",
        onClick: (event) => {
          event.preventDefault();
          void undo();
        },
      },
    });
  }

  /** Puts back what earlier batches wrote: how many are still marked, and whether a call was lost. */
  async function rollBack(
    changed: readonly MarkChanged[],
  ): Promise<{ remaining: number; lost: boolean }> {
    let restored = 0;
    let lost = false;
    for (const chunk of restoreChunks(restoreItemsOf(changed))) {
      try {
        const result = await restoreResponsesAction({ items: chunk });
        if (!result.ok) break;
        restored += result.data.restored;
      } catch {
        lost = true;
        break;
      }
    }
    return { remaining: changed.length - restored, lost };
  }

  /** Resolves true when every batch worked (the dialog closes), false after the error toast. */
  async function mark(ids: readonly string[], status: PresenceStatus | null): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    const unique = [...new Set(ids)];
    const total = unique.length;
    const changed: MarkChanged[] = [];
    let unchanged = 0;
    let skipped = 0;
    let skippedSpouses = 0;
    let done = 0;
    setProgress({ done, total });
    try {
      for (let i = 0; i < total; i += MARK_BATCH) {
        const part = unique.slice(i, i + MARK_BATCH);
        let result: Awaited<ReturnType<typeof markPresenceAction>>;
        try {
          result = await markPresenceAction({ ids: part, status });
        } catch {
          result = { ok: false, code: "network", message: UNKNOWN };
        }
        if (!result.ok) {
          // All or nothing: the batches already saved are rolled back (the server undid its own call).
          const back = changed.length > 0 ? await rollBack(changed) : { remaining: 0, lost: false };
          const { remaining } = back;
          // A call that threw (REV-71): the outcome of THAT batch is unknown, so never say "nobody".
          if (result.code === "network") toast.error(UNKNOWN);
          else if (result.code === "partial") toast.error(result.message);
          else if (remaining > 0) {
            toast.error(
              `Ne sono rimaste segnate ${remaining} su ${total}. Ricarica la pagina e controlla.`,
            );
          } else {
            toast.error(
              done > 0
                ? "Non ho segnato nessuno: qualcosa non ha funzionato. Riprova."
                : result.message,
            );
          }
          if (done > 0 || result.code === "partial" || result.code === "network") {
            reread(back.lost || result.code === "network");
          }
          return false;
        }
        changed.push(...result.data.changed);
        unchanged += result.data.unchanged;
        skipped += result.data.skipped;
        skippedSpouses += result.data.skippedSpouses ?? 0;
        done += part.length;
        setProgress({ done, total });
      }
    } finally {
      running.current = false;
      setProgress(null);
    }
    const message = markOutcomeText(status, {
      changed: changed.length,
      unchanged,
      skipped,
      skippedSpouses,
    });
    if (changed.length === 0) toast("Nessuna persona da cambiare.");
    else undoToast(message, changed);
    router.refresh();
    return true;
  }

  return { mark, progress };
}
