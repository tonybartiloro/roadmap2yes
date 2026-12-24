"use client";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { draftOf } from "@/features/rsvp/ResponseFields";
import {
  restoreItemsOf,
  type Presence,
  type PresenceStatus,
  type ResponseRow,
} from "@/features/rsvp/view";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import type { GuestView } from "./data";
import type { GuestSheetRsvp } from "./GuestSheet";
import { ConfirmDialog, type ConfirmRequest } from "./RecentlyDeleted";
import { useSetResponse } from "./use-set-response";
import { fullName } from "./view";

/** What was written and the screen has not read yet; `base` is the version the screen had then. */
interface Written {
  base: string | null;
  status: Presence;
  row: ResponseRow | null;
}

export interface ColumnPresence {
  shown: Presence;
  /** A write of this person is at work. */
  pending: boolean;
  choose: (status: Presence) => void;
}

/**
 * "Presenza" of the right column: one touch writes, the toast takes it back. Held by the screen, not
 * by the column, so that a write ends the same whoever is shown by then.
 */
export function useColumnPresence({ onWrite }: { onWrite: (personId: string) => void }): {
  of: (person: GuestView, rsvp: GuestSheetRsvp) => ColumnPresence;
  dialogs: ReactNode;
} {
  const router = useRouter();
  const answer = useSetResponse({ onStale: () => router.refresh(), named: true });
  const [written, setWritten] = useState<ReadonlyMap<string, Written>>(new Map());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const working = useRef(new Set<string>());
  const [leaving, setLeaving] = useState<ConfirmRequest | null>(null);

  const keep = (id: string, value: Written | null) =>
    setWritten((all) => {
      const next = new Map(all);
      if (value) next.set(id, value);
      else next.delete(id);
      return next;
    });
  const lock = (id: string, on: boolean) => {
    if (on) working.current.add(id);
    else working.current.delete(id);
    setBusy(new Set(working.current));
  };

  async function write(
    person: GuestView,
    rsvp: GuestSheetRsvp,
    before: Written | null,
    status: PresenceStatus | null,
  ) {
    const { id } = person;
    if (working.current.has(id)) return;
    const name = fullName(person);
    const base = rsvp.response?.updatedAt ?? null;
    onWrite(id);
    // the "Annulla" of the write before is no longer true
    toast.dismiss(`presence-${id}`);
    lock(id, true);
    const shown: Presence = status ?? "pending";
    keep(id, { base, status: shown, row: before?.row ?? null });
    // preferences as last written, not as the screen still has them
    const from = before?.row
      ? draftOf({ ...rsvp.response!, diet: before.row.diet, dietNote: before.row.diet_note })
      : draftOf(rsvp.response);
    const out = await answer.save(
      person,
      { ...from, status },
      before ? (before.row?.updated_at ?? null) : base,
    );
    lock(id, false);
    if (!out.ok) {
      keep(id, before);
      if (out.message !== null) {
        toast.error(out.lost ? out.message : `Presenza di ${name} non salvata. ${out.message}`, {
          id: `presence-error-${id}`,
          duration: UNDO_TOAST_MS,
        });
      }
      return;
    }
    const { previous, response } = out.outcome;
    keep(id, { base, status: shown, row: response });
    const items = restoreItemsOf([{ id, previous, token: response?.updated_at ?? null }]);
    toast(`Presenza di ${name} salvata.`, {
      id: `presence-${id}`,
      duration: UNDO_TOAST_MS,
      action: {
        label: "Annulla",
        onClick: () => {
          if (working.current.has(id)) return;
          lock(id, true);
          void answer.undo(items, name).then((back) => {
            lock(id, false);
            if (back) keep(id, null);
          });
        },
      },
    });
    router.refresh();
  }

  function of(person: GuestView, rsvp: GuestSheetRsvp): ColumnPresence {
    const entry = written.get(person.id);
    const fresh = entry && entry.base === (rsvp.response?.updatedAt ?? null) ? entry : null;
    const shown = fresh?.status ?? rsvp.presence;
    const pending = busy.has(person.id);
    return {
      shown,
      pending,
      choose(next) {
        if (next === shown || working.current.has(person.id)) return;
        const status = next === "pending" ? null : next;
        const prefs = fresh
          ? fresh.row && (fresh.row.diet.length > 0 || fresh.row.diet_note)
          : rsvp.response && (rsvp.response.diet.length > 0 || rsvp.response.dietNote);
        if (shown === "yes" && status !== "yes" && prefs) {
          setLeaving({
            title: "Cambi la presenza?",
            description: `Le preferenze di ${fullName(person)} verranno cancellate.`,
            confirmLabel: "Cambia",
            onConfirm: () => void write(person, rsvp, fresh, status),
          });
        } else void write(person, rsvp, fresh, status);
      },
    };
  }

  const dialogs = (
    <>
      <ConfirmDialog request={leaving} onClose={() => setLeaving(null)} />
      {answer.dialog}
    </>
  );
  return { of, dialogs };
}
