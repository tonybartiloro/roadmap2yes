"use client";

/** What the four forms of the page share: the footer, the saving and the conflict with the partner. */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useWrites } from "@/components/use-writes";
import type { PagePart } from "@/domain/page/contract";
import { useConflict } from "@/features/budget/use-conflict";
import { SheetAlert, SheetButtons } from "@/features/suppliers/SheetFrame";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { showPartAction } from "./actions";
import type { VersionedResult } from "./types";
import { CONFLICT_LABELS, conflictValue, PART_TITLES } from "./view";

export const SAVED = "Salvato.";
export const SAVED_OFF = "Salvato. Gli ospiti non la vedono ancora.";

export const PARTY_HINT = "Lo legge anche chi viene solo al party.";

export type EditorProps = {
  /** Saved: a sheet closes, the column stays. */
  onDone: () => void;
  /** "Annulla": what was typed goes. */
  onCancel: () => void;
  onPending: (pending: boolean) => void;
};

/** A text back = something of the form was not saved: it is shown and the form stays open. */
type Done = (version: number, data: unknown) => void | string | Promise<void | string>;

/** `visible` = the switch of the part as the page shows it now. */
export function useSave(
  { onDone, onCancel, onPending }: EditorProps,
  part: PagePart,
  visible: boolean,
) {
  const router = useRouter();
  const { ask, run } = useWrites();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  /** What to do once the save that is running has gone through, also after "Salva comunque". */
  const after = useRef<Done | null>(null);
  /** The save that is running leaves something to show. */
  const filled = useRef(false);

  /** Never "Salvato." alone when the guests do not see it: the switch is offered with it. */
  function said(shown: boolean) {
    if (shown) return void toast(SAVED);
    if (!filled.current) return void toast(SAVED_OFF);
    toast(SAVED_OFF, {
      duration: UNDO_TOAST_MS,
      action: {
        label: "Accendi",
        onClick: () =>
          void run(`la parte «${PART_TITLES[part]}»`, () =>
            showPartAction({ part, visible: true }),
          ),
      },
    });
  }

  const busy = (now: boolean) => {
    setPending(now);
    onPending(now);
  };

  async function finish(result: VersionedResult) {
    if (!result.ok) return setFormError(result.message);
    const failed = await after.current?.(result.data.version, result.data);
    if (failed) return setFormError(failed);
    // the database says whether the part is still on (an emptied one is switched off)
    said((result.data as { visible?: boolean }).visible ?? visible);
    onDone();
  }

  const conflict = useConflict({
    labels: CONFLICT_LABELS,
    formatValue: conflictValue,
    partnerName: "Il partner",
    onResolved: (result) => void finish(result),
    onCancel: () => {
      onCancel();
      router.refresh();
    },
  });

  /** One versioned write of a form. */
  async function save<R extends VersionedResult>(
    what: string,
    mine: Record<string, unknown>,
    version: number,
    send: (version: number) => Promise<R>,
    done: Done,
    something: boolean,
  ) {
    filled.current = something;
    setFormError(null);
    after.current = done;
    const write = (at: number) =>
      ask(
        what,
        () => send(at),
        () => true,
      ) as Promise<VersionedResult>;
    busy(true);
    try {
      const result = await write(version);
      if (!conflict.handle(result, mine, write, what)) await finish(result);
    } finally {
      busy(false);
    }
  }

  return { pending, busy, formError, setFormError, save, dialog: conflict.dialog };
}

export function EditorFooter({
  canWrite,
  label,
  pending,
  error,
  onCancel,
}: {
  canWrite: boolean;
  label: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
}) {
  if (!canWrite) {
    return <p className="text-muted-foreground text-sm">Potete guardare, non modificare.</p>;
  }
  return (
    <>
      {error ? <SheetAlert>{error}</SheetAlert> : null}
      <SheetButtons label={label} pending={pending} onCancel={onCancel} />
    </>
  );
}
