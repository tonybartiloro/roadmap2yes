"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { plural } from "@/components/format";
import { seatable } from "@/domain/guests";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { STALE_CODES, type GuestView, type TableView } from "./data";
import { toastOverModal, undoToastOverModal } from "./toast-over-modal";
import type { WitnessesChange } from "./seats-data";
import { setSeatWitnessesAction, undoSeatWitnessesAction } from "./seats-actions";

/** "Fai sedere i testimoni qui" (AC19): the live text under the switch, from the people. */
export function witnessesText(here: number, elsewhere: number, free = 0): string {
  const total = here + elsewhere + free;
  if (total === 0) return "Nessun testimone: segnalo dalla scheda di una persona.";
  if (elsewhere === total) {
    return elsewhere === 1
      ? "1 testimone siede già a un altro tavolo"
      : `${elsewhere} testimoni siedono già ad altri tavoli`;
  }
  const parts = [plural(total, "testimone", "testimoni")];
  if (elsewhere > 0)
    parts.push(
      elsewhere === 1
        ? "1 siede già a un altro tavolo"
        : `${elsewhere} siedono già ad altri tavoli`,
    );
  if (free > 0) parts.push("senza tavolo");
  return parts.join(", ");
}

/**
 * The switch of the wedding-party table's panel (AC19, design "Sposi e testimoni"). Mount it in the
 * panel of the table with `table.spouses`; for any other table it renders nothing.
 * - On: the witnesses without a table sit here; if some sit at other tables a dialog asks
 *   "Sposta" / "Lascia dove sono". A toast with Annulla (10 s) follows when someone moved.
 * - Off: the witnesses seated here are left without a table, toast "I testimoni sono senza tavolo."
 *   with Annulla (people, seats and the flag come back).
 * Read-only (`canEdit` false): the switch is disabled and the description still tells the truth.
 * `guests` = all the live people; the server decides what moves (it never trusts this list).
 */
export function WitnessesSwitch({
  table,
  guests,
  canEdit,
  onStale,
}: {
  table: Pick<TableView, "id" | "spouses" | "seatWitnesses">;
  guests: readonly GuestView[];
  canEdit: boolean;
  /** Called after a stale answer (the table is gone, the screen was out of date): reload. */
  onStale?: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [ask, setAsk] = useState<readonly string[] | null>(null);
  // The flag as the last answer left it, until the refreshed table says it itself (DESV-4): the
  // panel may hold a table read before the write.
  const [seen, setSeen] = useState<{ base: boolean; value: boolean } | null>(null);
  if (!table.spouses) return null;

  const fromTable = table.seatWitnesses === true;
  const on = seen && seen.base === fromTable ? seen.value : fromTable;
  // Party-only witnesses never sit (the server skips them too): not counted here.
  const witnesses = guests.filter((g) => g.witness === true && seatable(g));
  const here = witnesses.filter((g) => g.tableId === table.id);
  const elsewhere = witnesses.filter((g) => g.tableId !== null && g.tableId !== table.id);
  const free = witnesses.filter((g) => g.tableId === null);

  function failed(result: { code: string; message: string }) {
    toast.error(result.message);
    if (STALE_CODES.has(result.code)) {
      router.refresh();
      onStale?.();
    }
  }

  async function undo(change: WitnessesChange) {
    const result = await undoSeatWitnessesAction({
      tableId: table.id,
      previousOn: change.previousOn,
      previous: change.previous,
    });
    if (!result.ok) failed(result);
    else {
      setSeen({ base: fromTable, value: change.previousOn });
      toast("Ripristinato.", toastOverModal);
    }
    router.refresh();
  }

  async function apply(next: boolean, move: readonly string[]) {
    setPending(true);
    const result = await setSeatWitnessesAction({ tableId: table.id, on: next, move });
    setPending(false);
    if (!result.ok) return failed(result);
    const { changed } = result.data;
    setSeen({ base: fromTable, value: next });
    if (changed > 0) {
      toast(
        next
          ? `${plural(changed, "testimone siede", "testimoni siedono")} al tavolo degli sposi.`
          : "I testimoni sono senza tavolo.",
        {
          ...undoToastOverModal,
          action: {
            label: "Annulla",
            onClick: () => void undo(result.data),
          },
        },
      );
    }
    router.refresh();
  }

  function toggle(next: boolean) {
    if (!next) return void apply(false, []);
    if (elsewhere.length > 0) return setAsk(free.map((g) => g.id));
    void apply(
      true,
      free.map((g) => g.id),
    );
  }

  return (
    <div className="flex flex-col gap-1" data-testid="witnesses-switch">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <label htmlFor={id} className="text-base font-semibold">
          Fai sedere i testimoni qui
        </label>
        <Switch
          id={id}
          checked={on}
          disabled={!canEdit || pending}
          aria-describedby={`${id}-text`}
          onCheckedChange={toggle}
        />
      </div>
      <p id={`${id}-text`} aria-live="polite" className="text-muted-foreground text-base">
        {witnessesText(here.length, elsewhere.length, free.length)}
      </p>
      {!canEdit ? (
        <p className="text-muted-foreground text-base">Puoi guardare, non modificare.</p>
      ) : null}
      {ask ? (
        <AlertDialog open onOpenChange={(open) => (open ? undefined : setAsk(null))}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Fai sedere i testimoni qui</AlertDialogTitle>
              <AlertDialogDescription>
                {elsewhere.length === 1
                  ? "1 testimone siede già a un altro tavolo."
                  : `${elsewhere.length} testimoni siedono già ad altri tavoli.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annulla</AlertDialogCancel>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const move = ask;
                  setAsk(null);
                  void apply(true, move);
                }}
              >
                Lascia dove sono
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const move = [...ask, ...elsewhere.map((g) => g.id)];
                  setAsk(null);
                  void apply(true, move);
                }}
              >
                Sposta
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </div>
  );
}
