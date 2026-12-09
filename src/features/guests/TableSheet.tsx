"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Circle,
  RectangleHorizontal,
  RectangleVertical,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  capacityLoss,
  overText,
  parseCapacity,
  seatsText,
  TABLE_NAME_MAX,
  TABLE_SHAPES,
  validateTableName,
  type GuestTable,
  type Occupancy,
  type TableShape,
} from "@/domain/guests";
import { Field } from "@/features/decisions/form-bits";
import { useConflict } from "@/features/budget/use-conflict";
import { PanelContent } from "@/features/timeline/PanelContent";
import { assignGuestAction } from "./actions";
import { ChangeSeatDialog } from "./ChangeSeatDialog";
import type { GroupView, GuestView, TableView } from "./data";
import { formatConflictValue, SHAPE_LABELS, TABLE_FIELD_LABELS } from "./field-labels";
import { SeatList } from "./SeatList";
import { TableAddPeople } from "./TableAddPeople";
import { addTableAction, updateTableAction } from "./tables-actions";
import type { useGuestActions } from "./use-guest-actions";
import { fullName } from "./view";

const SHAPE_ICONS = { round: Circle, rect: RectangleHorizontal, rect_v: RectangleVertical };

/** "Mario Rossi, Anna Bianchi e altri 2 perdono il posto." (AC25): up to 3 names, else 2 and a count. */
function lossText(names: readonly string[]): string {
  if (names.length === 1) return `${names[0]} perde il posto.`;
  if (names.length <= 3) {
    return `${names.slice(0, -1).join(", ")} e ${names.at(-1)} perdono il posto.`;
  }
  return `${names[0]}, ${names[1]} e altri ${names.length - 2} perdono il posto.`;
}

/**
 * Create a table, or open one: "Posti" (the numbered seats, drag and "Cambia posto"), "Senza
 * posto", "Aggiungi persone" and "Aggiungi un gruppo intero", "Elimina il tavolo", and the form
 * (name, capacity 1-50 optional, shape) with the versioned edit and the conflict dialog. Lowering
 * the capacity warns, above "Salva", who loses the seat (AC25). The wedding-party table has no
 * capacity field and no "Elimina" (AC16). Mount with `key`. The position is not here: the map's
 * "Sposta" does it (`onMove`).
 */
export function TableSheet({
  table,
  occupancy,
  tables,
  members,
  guests,
  groups,
  actions,
  onClose,
  onDelete,
  onStale,
  readOnly = false,
  witnesses,
  onMove,
  onTableSaved,
  placeOnCreate = false,
  onCreated,
}: {
  /** `null` to create. */
  table: TableView | null;
  occupancy: Occupancy | null;
  tables: readonly GuestTable[];
  /** Live people at this table. */
  members: readonly GuestView[];
  /** All live people (for "Aggiungi persone"). */
  guests: readonly GuestView[];
  groups: readonly GroupView[];
  actions: ReturnType<typeof useGuestActions>;
  onClose: () => void;
  onDelete: (table: TableView) => void;
  onStale: () => void;
  /** Can see, cannot edit: no commands, "Puoi guardare, non modificare." */
  readOnly?: boolean;
  /**
   * SLOT of the wedding-party table: T11 mounts `WitnessesSwitch` here (it is rendered only for the
   * table of the spouses, after the seats and before "Aggiungi persone").
   */
  witnesses?: ReactNode;
  /** "Sposta" in the panel (the map's move bar); the button shows only when it is given. */
  onMove?: (table: TableView) => void;
  /** After an edit is saved, with the table id: the map checks for tables that now touch (D26). */
  onTableSaved?: (tableId: string) => void;
  /** Create only (from the Sala): the new table goes in the first free spot. */
  placeOnCreate?: boolean;
  /** After a successful create; `placed` is false when the room was full. */
  onCreated?: (tableId: string, placed: boolean) => void;
}) {
  const [name, setName] = useState(table?.name ?? "");
  const [capacity, setCapacity] = useState(
    table?.capacity === null || !table ? "" : String(table.capacity),
  );
  const [shape, setShape] = useState<TableShape>(table?.shape ?? "round");
  const [errors, setErrors] = useState<{ name?: string; capacity?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState<"people" | "group" | null>(null);
  const [changing, setChanging] = useState<GuestView | null>(null);

  const spousesTable = table?.spouses === true;
  const conflict = useConflict({
    labels: TABLE_FIELD_LABELS,
    formatValue: (field, value) => formatConflictValue(field, value),
    partnerName: "Il tuo partner",
    onResolved: (result) => {
      if (result.ok) {
        toast("Tavolo salvato.");
        if (table) onTableSaved?.(table.id);
        onClose();
      } else setFormError(result.message);
    },
    onCancel: () => {
      onClose();
      onStale();
    },
  });

  const cap = parseCapacity(capacity);
  const loss =
    table && !spousesTable && cap.ok && cap.capacity !== null
      ? capacityLoss(
          members.map((g) => ({ ...g, seat: g.seat ?? null })),
          cap.capacity,
        )
      : [];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    const found = {
      ...(validateTableName(name) ? { name: validateTableName(name)! } : {}),
      ...(!spousesTable && !cap.ok ? { capacity: cap.message } : {}),
    };
    setErrors(found);
    if (Object.keys(found).length > 0 || (!spousesTable && !cap.ok)) return;
    const capacityValue = spousesTable || !cap.ok ? null : cap.capacity;

    setPending(true);
    if (!table) {
      // `round` is the database default: not sent, so a database without shapes still creates it.
      const added = await addTableAction({
        name: name.trim(),
        capacity: capacityValue,
        ...(shape === "round" ? {} : { shape }),
        ...(placeOnCreate ? { place: true } : {}),
      });
      setPending(false);
      if (!added.ok) return setFormError(added.message);
      toast(
        placeOnCreate && !added.data.placed
          ? "La sala è piena: il tavolo è in Da posizionare."
          : "Tavolo creato.",
      );
      onCreated?.(added.data.tableId, added.data.placed);
      onClose();
      return;
    }
    const shapeChanged = shape !== (table.shape ?? "round");
    const values = {
      name: name.trim(),
      capacity: capacityValue,
      ...(shapeChanged ? { shape } : {}),
    };
    if (values.name === table.name && values.capacity === table.capacity && !shapeChanged) {
      setPending(false);
      return onClose();
    }
    const send = (version: number) =>
      updateTableAction({ tableId: table.id, version, table: values });
    const result = await send(table.version);
    setPending(false);
    if (conflict.handle(result, values, send)) return;
    if (result.ok) {
      toast(
        loss.length > 0
          ? loss.length === 1
            ? "1 persona è senza posto."
            : `${loss.length} persone sono senza posto.`
          : "Tavolo salvato.",
      );
      onTableSaved?.(table.id);
      onClose();
    } else setFormError(result.message);
  }

  async function remove(guest: GuestView) {
    const result = await assignGuestAction({ guestId: guest.id, tableId: null });
    if (!result.ok) toast.error(result.message);
    else toast(`${fullName(guest)} non è più al tavolo.`);
  }

  const over = occupancy ? overText(occupancy) : null;

  return (
    <>
      <Sheet open onOpenChange={(next) => (next || pending ? undefined : onClose())}>
        <PanelContent className="max-h-[92dvh] overflow-y-auto" aria-describedby="table-hint">
          <SheetHeader>
            <SheetTitle>{table ? table.name : "Crea tavolo"}</SheetTitle>
            <SheetDescription id="table-hint">
              {table && occupancy
                ? `${seatsText(occupancy)}.`
                : "Nome, forma e capienza (facoltativa, da 1 a 50)."}
            </SheetDescription>
          </SheetHeader>

          {table ? (
            <section aria-labelledby="table-members" className="flex flex-col gap-2">
              <h3 id="table-members" className="text-lg font-semibold">
                Posti
              </h3>
              {over ? (
                <p className="text-destructive flex items-center gap-1.5 text-base font-semibold">
                  <TriangleAlert aria-hidden className="size-4 shrink-0" />
                  {over}
                </p>
              ) : null}
              <SeatList
                table={table}
                members={members}
                tables={tables}
                numbered={table.shape !== undefined}
                readOnly={readOnly}
                onAdd={() => setAdding("people")}
                onChangeSeat={setChanging}
                onRemove={(g) => void remove(g)}
                onStale={onStale}
              />
              {spousesTable ? witnesses : null}
              {readOnly ? (
                <p className="text-muted-foreground">Puoi guardare, non modificare.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setAdding("people")}>
                      Aggiungi persone
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setAdding("group")}>
                      Aggiungi un gruppo intero
                    </Button>
                    {onMove ? (
                      <Button type="button" variant="outline" onClick={() => onMove(table)}>
                        Sposta
                      </Button>
                    ) : null}
                  </div>
                  {spousesTable ? (
                    <p className="text-muted-foreground text-sm">
                      Il tavolo degli sposi non si elimina.
                    </p>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      className="text-destructive justify-start"
                      onClick={() => onDelete(table)}
                    >
                      <Trash2 aria-hidden />
                      Elimina il tavolo
                    </Button>
                  )}
                </>
              )}
            </section>
          ) : null}
          {readOnly && table ? null : (
            <form noValidate onSubmit={submit} className="flex flex-col gap-4">
              <Field label="Nome del tavolo" error={errors.name}>
                {(control) => (
                  <Input
                    {...control}
                    value={name}
                    maxLength={TABLE_NAME_MAX}
                    required
                    autoComplete="off"
                    onChange={(event) => setName(event.target.value)}
                  />
                )}
              </Field>
              {spousesTable ? (
                <p className="text-muted-foreground text-sm">Un posto per ogni persona.</p>
              ) : (
                <Field
                  label="Capienza"
                  error={errors.capacity}
                  hint="Facoltativa: da 1 a 50 posti."
                >
                  {(control) => (
                    <Input
                      {...control}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={capacity}
                      onChange={(event) => setCapacity(event.target.value)}
                    />
                  )}
                </Field>
              )}
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 text-base font-medium">Forma</legend>
                <RadioGroup
                  aria-label="Forma"
                  value={shape}
                  onValueChange={(value) => setShape(value as TableShape)}
                  className="gap-1"
                >
                  {TABLE_SHAPES.map((s) => {
                    const Icon = SHAPE_ICONS[s];
                    return (
                      <div key={s} className="flex min-h-11 items-center gap-3">
                        <RadioGroupItem id={`shape-${s}`} value={s} />
                        <Label
                          htmlFor={`shape-${s}`}
                          className="flex flex-1 items-center gap-2 py-2 text-base font-normal"
                        >
                          <Icon aria-hidden className="size-5" />
                          {SHAPE_LABELS[s]}
                        </Label>
                      </div>
                    );
                  })}
                </RadioGroup>
              </fieldset>
              {loss.length > 0 ? (
                <p role="alert" className="text-destructive flex items-start gap-1.5 text-base">
                  <TriangleAlert aria-hidden className="mt-1 size-4 shrink-0" />
                  {lossText(loss.map(fullName))}
                </p>
              ) : null}
              {formError ? (
                <p role="alert" className="text-destructive text-base">
                  {formError}
                </p>
              ) : null}
              <SheetFooter>
                <Button type="submit" disabled={pending}>
                  {pending ? "Un attimo…" : table ? "Salva" : "Crea tavolo"}
                </Button>
                <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
                  Annulla
                </Button>
              </SheetFooter>
            </form>
          )}
        </PanelContent>
      </Sheet>
      {table && adding ? (
        <TableAddPeople
          mode={adding}
          table={table}
          tables={tables}
          guests={guests}
          groups={groups}
          actions={actions}
          onClose={() => setAdding(null)}
          onDone={onClose}
        />
      ) : null}
      {changing ? (
        <ChangeSeatDialog
          key={changing.id}
          guest={changing}
          tables={tables}
          guests={guests}
          onClose={() => setChanging(null)}
          onDone={onClose}
          onStale={onStale}
        />
      ) : null}
      {conflict.dialog}
    </>
  );
}
