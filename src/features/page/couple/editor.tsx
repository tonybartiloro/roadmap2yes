"use client";

/** What the four forms of the page share: the footer, the saving and the conflict with the partner. */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useWrites } from "@/components/use-writes";
import { useConflict } from "@/features/budget/use-conflict";
import { SheetAlert, SheetButtons } from "@/features/suppliers/SheetFrame";
import type { VersionedResult } from "./types";
import { CONFLICT_LABELS, conflictValue } from "./view";

export const PARTY_HINT = "Lo legge anche chi viene solo al party.";

export type EditorProps = {
  /** Saved: a sheet closes, the column stays. */
  onDone: () => void;
  /** "Annulla": what was typed goes. */
  onCancel: () => void;
  onPending: (pending: boolean) => void;
};

export function useSave({ onDone, onCancel, onPending }: EditorProps) {
  const router = useRouter();
  const { ask } = useWrites();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  /** What to do once the save that is running has gone through, also after "Salva comunque". */
  const after = useRef<((version: number, data: unknown) => void | Promise<void>) | null>(null);

  const busy = (now: boolean) => {
    setPending(now);
    onPending(now);
  };

  async function finish(result: VersionedResult) {
    if (!result.ok) return setFormError(result.message);
    await after.current?.(result.data.version, result.data);
    toast("Salvato.");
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
    done: (version: number, data: unknown) => void | Promise<void>,
  ) {
    setFormError(null);
    after.current = done;
    const write = (at: number) =>
      ask(
        what,
        () => send(at),
        () => true,
      ) as Promise<VersionedResult>;
    busy(true);
    const result = await write(version);
    if (!conflict.handle(result, mine, write, what)) await finish(result);
    busy(false);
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
