"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SPOUSE_SEAT, isSpouse, liveTableOf, seatChoices, type GuestTable } from "@/domain/guests";
import { Field, NativeSelect } from "@/features/decisions/form-bits";
import { useMediaQuery } from "@/features/timeline/use-media-query";
import type { GuestView } from "./data";
import { moveToSeat, seatsOf } from "./SeatList";
import { fullName } from "./view";

/** Why a seat cannot be picked, or `null` when it can (free, or a swap). */
function blocked(
  occupant: GuestView | undefined,
  guest: GuestView,
  table: GuestTable,
  here: GuestTable | null,
): string | null {
  if (!occupant) return null;
  if (!here) return `occupato da ${occupant.firstName}: scegli un posto libero`;
  if (here.id !== table.id && (isSpouse(occupant) || isSpouse(guest))) {
    return "occupato da uno sposo: non si scambia";
  }
  return null;
}

type Part = ComponentType<{ children?: ReactNode }>;
/** The dialog and the drawer have the same four parts under different names. */
interface Parts {
  Header: Part;
  Footer: Part;
  Title: Part;
  Description: Part;
}

function Body({
  guest,
  tables,
  guests,
  onClose,
  onDone,
  onStale,
  Header,
  Footer,
  Title,
  Description,
}: Props & Parts) {
  const live = tables.filter((t) => !t.deletedAt);
  const spouse = isSpouse(guest);
  const choices = spouse ? live.filter((t) => t.spouses) : live;
  const here = liveTableOf(guest, tables);
  const [tableId, setTableId] = useState(
    here && choices.some((t) => t.id === here.id) ? here.id : (choices[0]?.id ?? ""),
  );
  const [seat, setSeat] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const table = choices.find((t) => t.id === tableId);
  const people = table ? guests.filter((g) => !g.deletedAt && g.tableId === table.id) : [];
  const extra = table && table.capacity === null ? 1 : 0;
  const count = table ? seatsOf(table, people) + extra : 0;
  const options = table
    ? seatChoices(
        people.map((g) => ({ id: g.id, seat: g.seat ?? null })),
        count,
        guest.id,
      )
    : [];
  const byId = new Map(people.map((g) => [g.id, g]));
  const rows = options.map((o) => {
    const occupant = o.occupantId ? byId.get(o.occupantId) : undefined;
    const why = table ? blocked(occupant, guest, table, here) : null;
    const reserved =
      !o.own && table?.spouses && (o.seat === SPOUSE_SEAT.A || o.seat === SPOUSE_SEAT.B)
        ? " · posto degli sposi"
        : "";
    const state = o.own
      ? "il suo posto"
      : occupant
        ? (why ?? `occupato da ${occupant.firstName}: vi scambiate`)
        : "libero";
    return {
      ...o,
      occupant,
      disabled: o.own || why !== null,
      text: `Posto ${o.seat} · ${state}${reserved}`,
    };
  });
  const allTaken = rows.length > 0 && rows.every((r) => r.occupant || r.own);

  async function confirm() {
    const picked = rows.find((r) => r.seat === seat);
    if (!table || !picked || picked.disabled) return;
    setBusy(true);
    setError(null);
    const result = await moveToSeat({
      guest,
      table,
      seat: picked.seat,
      occupant: picked.occupant ?? null,
      tables,
    });
    setBusy(false);
    if (result.ok) return (onDone ?? onClose)();
    setError(result.message);
    if (result.stale) onStale?.();
  }

  return (
    <>
      <Header>
        <Title>Cambia posto</Title>
        <Description>{fullName(guest)}</Description>
      </Header>
      <Field label="Tavolo">
        {(control) => (
          <NativeSelect
            {...control}
            value={tableId}
            disabled={spouse}
            onChange={(event) => {
              setTableId(event.target.value);
              setSeat(null);
              setError(null);
            }}
          >
            {!here ? <option value="">Scegli un tavolo</option> : null}
            {choices.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      {spouse ? (
        <p className="text-muted-foreground text-sm">Gli sposi siedono sempre al loro tavolo.</p>
      ) : null}
      {table ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-base font-medium">Posto</legend>
          {allTaken ? (
            <p className="text-muted-foreground text-sm">
              Tutti i posti sono occupati: puoi scambiare.
            </p>
          ) : null}
          <RadioGroup
            aria-label="Posto"
            value={seat === null ? "" : String(seat)}
            onValueChange={(value) => {
              setSeat(Number(value));
              setError(null);
            }}
            className="max-h-[40dvh] gap-1 overflow-y-auto"
          >
            {rows.map((r) => (
              <div key={r.seat} className="flex min-h-11 items-center gap-3">
                <RadioGroupItem
                  id={`seat-${r.seat}`}
                  value={String(r.seat)}
                  disabled={r.disabled}
                />
                <Label
                  htmlFor={`seat-${r.seat}`}
                  className={`flex-1 py-2.5 text-base font-normal ${r.disabled ? "text-muted-foreground" : ""}`}
                >
                  {r.text}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-base">
          {error}
        </p>
      ) : null}
      <Footer>
        <Button type="button" disabled={busy || seat === null} onClick={() => void confirm()}>
          {busy ? "Un attimo…" : "Conferma"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Annulla
        </Button>
      </Footer>
    </>
  );
}

interface Props {
  /** The person who changes seat. */
  guest: GuestView;
  /** All the tables (deleted ones are ignored). */
  tables: readonly GuestTable[];
  /** All live people: who sits where decides "libero" and "vi scambiate". */
  guests: readonly GuestView[];
  /** "Annulla", Esc, or closing: nothing changed. */
  onClose: () => void;
  /** After a successful change; defaults to `onClose`. The panel passes its own close so the Annulla toast is reachable. */
  onDone?: () => void;
  /** Called after a stale answer (`seat_taken`, `seat_out_of_range`, `table_deleted`...): reload. */
  onStale?: () => void;
}

/**
 * "Cambia posto" (AC23): pick a table (a spouse only the wedding-party table) and a seat from the
 * list, each saying "libero" or "occupato da Anna: vi scambiate". Drawer on phones, Dialog from
 * 768 px. Mount it only while open, with `key={guest.id}`; it closes itself after a successful
 * change (toast with Annulla) and on "Annulla". The panel and the person sheet both use it.
 */
export function ChangeSeatDialog(props: Props) {
  const desktop = useMediaQuery("(min-width: 768px)");
  if (desktop) {
    return (
      <Dialog open onOpenChange={(next) => (next ? undefined : props.onClose())}>
        <DialogContent>
          <Body
            {...props}
            Header={DialogHeader}
            Footer={DialogFooter}
            Title={DialogTitle}
            Description={DialogDescription}
          />
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open onOpenChange={(next) => (next ? undefined : props.onClose())}>
      <DrawerContent>
        <Body
          {...props}
          Header={DrawerHeader}
          Footer={DrawerFooter}
          Title={DrawerTitle}
          Description={DrawerDescription}
        />
      </DrawerContent>
    </Drawer>
  );
}
