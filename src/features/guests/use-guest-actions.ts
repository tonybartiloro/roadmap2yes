"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { plural } from "@/components/format";
import type { ActionFailure } from "@/features/decisions/types";
import { ONLY_SPOUSES, spousesSkippedText } from "@/features/rsvp/use-presence-actions";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import {
  bulkGuestsAction,
  emptyDeletedAction,
  purgeEntityAction,
  removeEntityAction,
  restoreEntityAction,
  setPartyOnlyAction,
  undoBulkAction,
  undoPartyAction,
} from "./actions";
import {
  STALE_CODES,
  type BulkOp,
  type BulkPrevious,
  type EmptyScope,
  type EntityKind,
} from "./data";

export interface Target {
  kind: EntityKind;
  id: string;
  version: number;
}

/** "38 persone eliminate." + ", 2 sposi saltati" -> "38 persone eliminate, 2 sposi saltati." */
function withSpouses(text: string, spouses: string): string {
  return spouses === "" ? text : `${text.replace(/\.$/, "")}${spouses}.`;
}

/** "2 solo al party saltati" (the outcome of "Assegna a tavolo", AC6). */
export const partySkippedText = (n: number): string =>
  n === 1 ? "1 solo al party saltato" : `${n} solo al party saltati`;

const UNDO_FAILED = "Non sono riuscito ad annullare.";
const STALE = "Nel frattempo qualcosa è cambiato: ho ricaricato la versione attuale.";

/**
 * The writes of the list that end in a toast with "Annulla" (>= 8 s) or in a plain toast: delete,
 * restore, delete for good, "Svuota" and the bulk actions with their undo (AC7, AC10, AC11).
 * Every failure is a fixed text from the server action; the screen is reloaded when it is stale.
 */
export function useGuestActions({
  onRestored,
}: {
  /** A person brought back from here. */
  onRestored?: (guestId: string) => void;
} = {}) {
  const router = useRouter();

  /** Shows the fixed message; reloads only when the screen is stale (conflict, "partial", gone). */
  function fail(result: ActionFailure): false {
    toast.error(result.code === "conflict" ? STALE : result.message);
    if (result.code === "conflict" || STALE_CODES.has(result.code)) router.refresh();
    return false;
  }

  function undoToast(message: string, onUndo: () => Promise<void>) {
    toast(message, {
      duration: UNDO_TOAST_MS,
      action: { label: "Annulla", onClick: () => void onUndo() },
    });
  }

  async function restore(target: Target, message = "Ripristinato."): Promise<boolean> {
    const result = await restoreEntityAction(target);
    if (!result.ok) return fail(result);
    if (target.kind === "guest") onRestored?.(target.id);
    // A table whose spot was taken comes back in "Da posizionare" and says so (AC10, P10).
    const notice = "notice" in result.data ? result.data.notice : null;
    toast(notice ?? message);
    return true;
  }

  /** Soft delete with the "Annulla" toast that puts it back. */
  async function remove(target: Target, label: string): Promise<boolean> {
    const result = await removeEntityAction(target);
    if (!result.ok) return fail(result);
    const version = result.data.version;
    undoToast(`${label} eliminato.`, async () => {
      const back = await restoreEntityAction({ ...target, version });
      if (!back.ok) fail(back);
      else if (target.kind === "guest") onRestored?.(target.id);
    });
    return true;
  }

  async function purge(target: { kind: EntityKind; id: string }): Promise<boolean> {
    const result = await purgeEntityAction(target);
    if (!result.ok) return fail(result);
    toast("Eliminato per sempre.");
    return true;
  }

  async function empty(scope: EmptyScope): Promise<boolean> {
    const result = await emptyDeletedAction({ scope });
    if (!result.ok) return fail(result);
    toast("Eliminati per sempre.");
    return true;
  }

  /** Assign to a group/table, delete or restore many people; "Annulla" replays `previous`. */
  async function bulk(
    op: BulkOp,
    ids: readonly string[],
    message: (changed: number) => string,
    target?: string,
  ): Promise<boolean> {
    const result = await bulkGuestsAction({ ids, op, ...(target ? { target } : {}) });
    if (!result.ok) return fail(result);
    const { previous, changed, skipped } = result.data;
    // "Assegna a tavolo" leaves out who comes only to the party (AC6): the outcome says how many.
    const skippedParty = result.data.skippedParty ?? 0;
    // AC17: the spouses are left out and the outcome says how many; only spouses = nothing done.
    if (changed === 0 && skipped > 0 && skippedParty === 0) {
      toast(ONLY_SPOUSES);
      return true;
    }
    if (changed === 0 && skippedParty > 0) {
      toast(`${partySkippedText(skippedParty)}: nessuna modifica.`);
      return true;
    }
    const spouses =
      (skipped > 0 ? `, ${spousesSkippedText(skipped)}` : "") +
      (skippedParty > 0 ? `, ${partySkippedText(skippedParty)}` : "");
    undoToast(withSpouses(message(changed), spouses), async () => {
      const back = await undoBulkAction({ previous });
      if (back.ok) {
        const left = back.data.skipped > 0 ? `, ${spousesSkippedText(back.data.skipped)}` : "";
        toast(
          withSpouses(
            `Annullato: ${plural(back.data.restored, "persona ripristinata", "persone ripristinate")}.`,
            left,
          ),
        );
      } else fail(back);
    });
    return true;
  }

  /** Toast with "Annulla" (>= 8 s) that puts the sign, the table and the seat back (AC3). */
  function partyUndo(previous: readonly BulkPrevious[], message: string) {
    undoToast(message, () => partyUndoNow(previous));
  }

  /** The Annulla itself: puts it back and says how it went (failures and "posto già occupato"). */
  async function partyUndoNow(previous: readonly BulkPrevious[]) {
    const back = await undoPartyAction({ previous });
    if (back.ok) toast(back.data.message);
    else if (back.code === "conflict" || STALE_CODES.has(back.code)) fail(back);
    else toast.error(UNDO_FAILED);
  }

  /** "Assegna… > Viene a": `value` true = "Solo al party". Resolves true when it worked. */
  async function setParty(ids: readonly string[], value: boolean): Promise<boolean> {
    const result = await setPartyOnlyAction({ ids, value });
    if (!result.ok) return fail(result);
    const { previous, changed, skipped } = result.data;
    if (changed === 0) {
      toast(skipped > 0 ? ONLY_SPOUSES : "Nessuno cambia.");
      return true;
    }
    const what = value ? "viene solo al party" : "viene a tutto";
    const manyWhat = value ? "vengono solo al party" : "vengono a tutto";
    const text = `${plural(changed, `persona ora ${what}`, `persone ora ${manyWhat}`)}`;
    partyUndo(previous, skipped > 0 ? `${text}, ${spousesSkippedText(skipped)}` : text);
    return true;
  }

  return { remove, restore, purge, empty, bulk, setParty, partyUndo, partyUndoNow };
}
