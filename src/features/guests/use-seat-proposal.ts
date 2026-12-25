"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { plural } from "@/components/format";
import { EMPTY_PROPOSAL, proposalItems, proposeSeats } from "@/domain/guests";
import type { Presence } from "@/features/rsvp/view";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { GENERIC_ERROR, type GroupView, type GuestView, type TableView } from "./data";
import { acceptSeatsAction, undoAcceptSeatsAction } from "./proposal-actions";
import type { SeatItem } from "./proposal-data";

export interface ProposalData {
  /** Live people. */
  guests: readonly GuestView[];
  groups: readonly GroupView[];
  tables: readonly TableView[];
  /** `null` = the answers could not be read: nobody knows who said no. */
  presence: ReadonlyMap<string, { presence: Presence }> | null;
}

const NOBODY: ReadonlySet<string> = new Set();

/** What the toast says after "Annulla" (AC8). */
export function undoneText(removed: number, kept: number): string {
  if (kept === 0) {
    return `Annullato: ${plural(removed, "persona", "persone")} di nuovo senza tavolo.`;
  }
  if (removed === 0) return "Niente da annullare: nel frattempo è cambiato tutto.";
  const left =
    kept === 1
      ? "Una nel frattempo è cambiata e resta com'è."
      : `${kept} nel frattempo sono cambiate e restano come sono.`;
  return `Annullato per ${plural(removed, "persona", "persone")}. ${left}`;
}

async function undo(items: SeatItem[], refresh: () => void) {
  try {
    const result = await undoAcceptSeatsAction({ items });
    if (result.ok) toast(undoneText(result.data.removed, result.data.kept));
    else toast.error(result.message);
  } catch {
    toast.error(GENERIC_ERROR);
    refresh();
  }
}

/**
 * The preview of "Proponi i posti". It works on the COPY of the data taken at opening: a refresh
 * behind it never changes what the couple is reading. Only after `seats_changed` the copy is taken
 * again, once the fresh data have arrived, keeping who was unticked (AC7).
 */
export function useSeatProposal(current: ProposalData) {
  const router = useRouter();
  const [data, setData] = useState<ProposalData | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(NOBODY);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** How many times the proposal was made again, for the notice and its focus. */
  const [remade, setRemade] = useState(0);
  const [retaking, setRetaking] = useState(false);
  /** A save whose answer never came: it may have arrived. */
  const [unsure, setUnsure] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  if (retaking && !refreshing) {
    setRetaking(false);
    setPending(false);
    setData(current);
    setRemade((n) => n + 1);
  }

  const proposal = useMemo(() => {
    if (!data?.presence) return EMPTY_PROPOSAL;
    const { presence, guests, groups, tables } = data;
    return proposeSeats({
      guests,
      groups,
      tables,
      presenceOf: (id) => presence.get(id)?.presence ?? "pending",
    });
  }, [data]);

  function open() {
    setData(current);
    setOff(NOBODY);
    setError(null);
    setRemade(0);
    setUnsure(false);
  }

  function close() {
    if (pending) return;
    setData(null);
    if (unsure) router.refresh();
  }

  /** Ticks or unticks these people; the others do not move (AC6). */
  function set(ids: readonly string[], on: boolean) {
    setOff((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (on) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  async function accept() {
    const items = proposalItems(proposal, off);
    if (items.length === 0 || pending) return;
    setPending(true);
    setError(null);
    let result;
    try {
      result = await acceptSeatsAction({ items });
    } catch {
      setError(GENERIC_ERROR);
      setUnsure(true);
      setPending(false);
      return;
    }
    if (result.ok) {
      const seated = result.data.seated.map(({ id, table_id }) => ({ id, table_id }));
      setPending(false);
      setData(null);
      toast(`${plural(seated.length, "persona", "persone")} a tavola.`, {
        duration: UNDO_TOAST_MS,
        action: { label: "Annulla", onClick: () => void undo(seated, () => router.refresh()) },
      });
    } else if (result.code === "seats_changed") {
      setRetaking(true);
      startRefresh(() => router.refresh());
    } else {
      setError(result.message);
      setPending(false);
    }
  }

  return { data, proposal, off, pending, error, remade, open, close, set, accept };
}
