"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { plural } from "@/components/format";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { PartyPlan } from "@/domain/guests";
import { PanelContent } from "@/features/timeline/PanelContent";
import { Field, NativeSelect } from "@/features/decisions/form-bits";
import { spousesSkippedText } from "@/features/rsvp/use-presence-actions";
import type { GroupView, TableView } from "./data";
import { MAX_SELECTION, SELECTION_TOO_LARGE } from "./schemas";
import { fullName } from "./view";
import { partySkippedText } from "./use-guest-actions";
import {
  groupChoiceError,
  GroupPicker,
  NO_GROUP,
  resolveGroup,
  type GroupChoice,
} from "./GroupPicker";

const MAX_NAMES = 5;

/** The sheet the bar has open. */
export type BarSheet = "menu" | "assign" | "seat" | "party" | null;

/** "12 cambiano, 3 hanno già questo valore, 2 sposi saltati." computed before confirming (AC3). */
function outcomeText(plan: PartyPlan): string {
  const parts = [
    ...(plan.changing.length > 0 ? [plural(plan.changing.length, "cambia", "cambiano")] : []),
    ...(plan.already > 0
      ? [`${plan.already} ${plan.already === 1 ? "ha" : "hanno"} già questo valore`]
      : []),
    ...(plan.spousesSkipped > 0 ? [spousesSkippedText(plan.spousesSkipped)] : []),
  ];
  const detail = parts.length > 0 ? `${parts.join(", ")}.` : "";
  return plan.changing.length === 0 ? `Nessuno cambia. ${detail}`.trim() : detail;
}

/** "Lasciano il tavolo: A, B, C, D, E e altri 12." (at most five names). */
function leavingText(people: readonly Parameters<typeof fullName>[0][]): string {
  const names = people.slice(0, MAX_NAMES).map(fullName);
  const rest = people.length - names.length;
  const lead = people.length === 1 ? "Lascia il tavolo" : "Lasciano il tavolo";
  return `${lead}: ${names.join(", ")}${rest > 0 ? ` e altri ${rest}` : ""}.`;
}

/**
 * Room at the end of the list, as tall as the bar really is: its rows wrap differently with other
 * fonts, text sizes and widths, and a fixed amount left the last person under it.
 * It never shrinks while selecting: the rows would move under the finger.
 */
function useBarHeight() {
  const bar = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setHeight((known = 0) => Math.max(known, el.offsetHeight)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { bar, height };
}

/**
 * Multiple selection (AC7): "{n} selezionati", "Seleziona tutti i {m} filtrati", then Assegna a
 * gruppo, Elimina and Fine. Both actions end in a toast with "Annulla" (done by the screen).
 * "Assegna a tavolo" appears only when a live table exists; `extraActions` is a further slot.
 * With `onMarkPresence` the two assignments move under "Assegna…" (DES-72); the sheets are the same.
 */
export function SelectionBar({
  selectedCount,
  filteredCount,
  filtering = false,
  groups,
  busy,
  onSelectAll,
  onClear,
  onDone,
  tables = [],
  onAssignGroup,
  onAssignTable,
  onDelete,
  onMarkPresence,
  extraActions,
  onlySpouses = false,
  skippedSpouses = 0,
  skippedParty = 0,
  partyPlan,
  onSetParty,
  vertical = false,
  sheet,
  onSheet,
}: {
  /** The open sheet, held by the caller so it outlives the bar moving at 1024 px. */
  sheet?: BarSheet;
  onSheet?: (sheet: BarSheet) => void;
  /** "Solo al party" among the selected: "Assegna a tavolo" says it leaves them out (AC6). */
  skippedParty?: number;
  /** The outcome of "Viene a" before it is done; given with `onSetParty`. */
  partyPlan?: (value: boolean) => PartyPlan;
  /** "Assegna… > Viene a" (`value` true = "Solo al party"); absent below m3 and without write. */
  onSetParty?: (value: boolean) => Promise<boolean>;
  /** Spouses among the selected: the assign sheets say they are left out (AC17), like Presenze. */
  skippedSpouses?: number;
  /** Every selected person is a spouse: the actions that skip them are disabled. */
  onlySpouses?: boolean;
  selectedCount: number;
  filteredCount: number;
  /** Filters or search active: the button says "filtrati", otherwise just "tutti". */
  filtering?: boolean;
  groups: readonly GroupView[];
  busy: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onDone: () => void;
  /** Resolves true when the assignment worked (the sheet closes). */
  onAssignGroup: (groupId: string) => Promise<boolean>;
  /** LIVE tables: "Assegna a tavolo" exists only with at least one (AC16). */
  tables?: readonly TableView[];
  onAssignTable?: (tableId: string) => Promise<boolean>;
  onDelete: () => void;
  /**
   * Given only to who can write RSVP answers (R-07 AC7, design §4): the bar reads "Segna presenza",
   * "Assegna…" (a menu with "Assegna a gruppo" and, with tables, "Assegna a tavolo"), Elimina, Fine.
   * Without it the bar is the one of R-03.
   */
  onMarkPresence?: () => void;
  extraActions?: React.ReactNode;
  /** In the right column of the computer: a card with the buttons one under the other. */
  vertical?: boolean;
}) {
  const { bar, height } = useBarHeight();
  const [own, setOwn] = useState<BarSheet>(null);
  const opened = sheet === undefined ? own : sheet;
  const show = (next: BarSheet) => (onSheet ?? setOwn)(next);
  const opener = (name: BarSheet) => (open: boolean) => show(open ? name : null);
  const menu = opened === "menu";
  const assigning = opened === "assign";
  const seating = opened === "seat";
  const partyOpen = opened === "party";
  const setMenu = opener("menu");
  const setAssigning = opener("assign");
  const setSeating = opener("seat");
  const setPartyOpen = opener("party");
  const canSeat = tables.length > 0 && onAssignTable !== undefined;
  const [tableId, setTableId] = useState("");
  const [tableError, setTableError] = useState<string | undefined>();
  const [choice, setChoice] = useState<GroupChoice>(NO_GROUP);
  const [error, setError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [partyValue, setPartyValue] = useState(true);
  const plan = onSetParty && partyPlan && partyOpen ? partyPlan(partyValue) : null;
  const tooMany = selectedCount > MAX_SELECTION;
  const none = selectedCount === 0 || tooMany;
  // Only spouses selected: delete and assign would change nobody (they are skipped, AC17).
  const noChange = none || onlySpouses;
  // Only party-only people (and spouses) selected: nobody can sit, the sheet says why.
  const nobodySeats = skippedParty > 0 && selectedCount - skippedSpouses - skippedParty <= 0;
  const allSelected = selectedCount >= filteredCount && filteredCount > 0;

  async function assign() {
    const message = groupChoiceError(choice, true);
    setError(message ?? undefined);
    if (message) return;
    setFailure(null);
    const resolved = await resolveGroup(choice);
    if (!resolved.ok || !resolved.groupId)
      return setFailure(resolved.ok ? "Scegli un gruppo." : resolved.message);
    // A group created just now stays chosen: a retry must not create a second one with that name.
    if (choice.kind === "new") setChoice({ kind: "existing", id: resolved.groupId });
    if (await onAssignGroup(resolved.groupId)) {
      setAssigning(false);
      setChoice(NO_GROUP);
    }
  }

  return (
    <>
      {vertical ? null : <div aria-hidden className="h-52 print:hidden" style={{ height }} />}
      <div
        ref={bar}
        role="region"
        aria-label="Azioni sulla selezione"
        className={
          vertical
            ? "bg-card shadow-card flex flex-col gap-2 rounded-[24px] p-5"
            : "border-border glass-float fixed inset-x-3 bottom-[var(--bar-space)] z-30 flex flex-col gap-1 rounded-lg border p-2 shadow-lg md:right-4 md:bottom-4 md:left-auto md:w-[28rem]"
        }
        data-testid="selection-bar"
      >
        {/* Mounted before the sheet opens, so the first outcome (and each change) is announced. */}
        <p role="status" aria-live="polite" className="sr-only">
          {plan
            ? `${outcomeText(plan)}${plan.leavingTable.length > 0 ? ` ${leavingText(plan.leavingTable)}` : ""}`
            : ""}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-base font-semibold">
            {selectedCount} {selectedCount === 1 ? "selezionato" : "selezionati"}
          </p>
          {/* the negative margin puts the words flush with the edge of the buttons below */}
          <Button
            type="button"
            variant="ghost"
            className="-mr-2 px-2"
            onClick={allSelected ? onClear : onSelectAll}
          >
            {allSelected
              ? "Deseleziona tutti"
              : `Seleziona tutti i ${filteredCount}${filtering ? " filtrati" : ""}`}
          </Button>
        </div>
        {tooMany ? (
          <p role="alert" className="text-sm">
            {SELECTION_TOO_LARGE}
          </p>
        ) : none ? (
          <p className="text-muted-foreground text-sm">
            Scegli almeno una persona per usare le azioni.
          </p>
        ) : null}
        {/* From 768 px the panel is 28 rem: a 2 x 2 grid, never one button alone on a second row. */}
        <div
          className={
            vertical ? "flex flex-col gap-2" : "flex flex-wrap gap-2 md:grid md:grid-cols-2"
          }
        >
          {onMarkPresence ? (
            <>
              <Button type="button" disabled={none || busy} onClick={onMarkPresence}>
                Segna presenza
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-haspopup="dialog"
                disabled={noChange || busy}
                onClick={() => setMenu(true)}
              >
                Assegna…
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={noChange || busy}
                onClick={() => setAssigning(true)}
              >
                Assegna a gruppo
              </Button>
              {canSeat ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={noChange || busy}
                  onClick={() => setSeating(true)}
                >
                  Assegna a tavolo
                </Button>
              ) : null}
              {onSetParty ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={noChange || busy}
                  onClick={() => setPartyOpen(true)}
                >
                  Viene a
                </Button>
              ) : null}
            </>
          )}
          {extraActions}
          <Button
            type="button"
            variant="outline"
            disabled={noChange || busy}
            className="text-destructive"
            onClick={onDelete}
          >
            Elimina
          </Button>
          <Button type="button" variant="ghost" onClick={onDone}>
            Fine
          </Button>
        </div>

        <Sheet open={menu} onOpenChange={setMenu}>
          <PanelContent aria-describedby={undefined}>
            <SheetHeader>
              <SheetTitle>Assegna</SheetTitle>
              <SheetDescription className="sr-only">Scegli un&apos;azione</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                variant="outline"
                className="justify-start"
                onClick={() => {
                  setAssigning(true);
                }}
              >
                Assegna a gruppo
              </Button>
              {canSeat ? (
                <Button
                  type="button"
                  variant="outline"
                  className="justify-start"
                  onClick={() => {
                    setMenu(false);
                    setSeating(true);
                  }}
                >
                  Assegna a tavolo
                </Button>
              ) : null}
              {onSetParty ? (
                <Button
                  type="button"
                  variant="outline"
                  className="justify-start"
                  onClick={() => {
                    setMenu(false);
                    setPartyOpen(true);
                  }}
                >
                  Viene a
                </Button>
              ) : null}
            </div>
          </PanelContent>
        </Sheet>

        <Sheet open={partyOpen} onOpenChange={setPartyOpen}>
          <PanelContent aria-describedby={undefined}>
            <SheetHeader>
              <SheetTitle>Viene a</SheetTitle>
              <SheetDescription className="sr-only">
                Scegli se le persone scelte vengono a tutto o solo al party.
              </SheetDescription>
            </SheetHeader>
            <RadioGroup
              aria-label="Viene a"
              value={partyValue ? "party" : "all"}
              onValueChange={(next) => setPartyValue(next === "party")}
              className="gap-0"
            >
              {[
                { value: "all", label: "Tutto" },
                { value: "party", label: "Solo al party" },
              ].map((option) => (
                <div key={option.value} className="flex min-h-11 items-center gap-3">
                  <RadioGroupItem id={`party-bulk-${option.value}`} value={option.value} />
                  <Label
                    htmlFor={`party-bulk-${option.value}`}
                    className="flex-1 py-2.5 text-base font-normal"
                  >
                    {option.label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
            {plan ? (
              <div className="flex flex-col gap-2 text-base">
                <p>{outcomeText(plan)}</p>
                {plan.leavingTable.length > 0 ? <p>{leavingText(plan.leavingTable)}</p> : null}
              </div>
            ) : null}
            <SheetFooter>
              <Button
                type="button"
                disabled={busy || plan === null || plan.changing.length === 0}
                onClick={() =>
                  void onSetParty?.(partyValue).then((ok) => {
                    if (ok) setPartyOpen(false);
                  })
                }
              >
                {busy ? "Un attimo…" : "Segna"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setPartyOpen(false)}>
                Annulla
              </Button>
            </SheetFooter>
          </PanelContent>
        </Sheet>

        <Sheet open={assigning} onOpenChange={setAssigning}>
          <PanelContent aria-describedby="assign-hint">
            <SheetHeader>
              <SheetTitle>Assegna a gruppo</SheetTitle>
              <SheetDescription id="assign-hint">
                {plural(selectedCount - skippedSpouses, "persona", "persone")} andranno nel gruppo
                scelto.
                {skippedSpouses > 0 ? ` ${spousesSkippedText(skippedSpouses)}.` : ""}
              </SheetDescription>
            </SheetHeader>
            <GroupPicker
              groups={groups}
              value={choice}
              onChange={setChoice}
              error={error}
              allowNone={false}
            />
            {failure ? (
              <p role="alert" className="text-destructive text-base">
                {failure}
              </p>
            ) : null}
            <SheetFooter>
              <Button type="button" disabled={busy} onClick={() => void assign()}>
                {busy ? "Un attimo…" : "Assegna"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setAssigning(false)}>
                Annulla
              </Button>
            </SheetFooter>
          </PanelContent>
        </Sheet>

        <Sheet open={seating} onOpenChange={setSeating}>
          <PanelContent aria-describedby="seat-bar-hint">
            <SheetHeader>
              <SheetTitle>Assegna a tavolo</SheetTitle>
              <SheetDescription id="seat-bar-hint">
                {nobodySeats ? (
                  "Chi viene solo al party non ha posto a tavola: nessuno da far sedere."
                ) : (
                  <>
                    {plural(selectedCount - skippedSpouses - skippedParty, "persona", "persone")}{" "}
                    andranno al tavolo scelto. Se è pieno puoi andare oltre la capienza: lo vedrai
                    scritto.
                    {skippedSpouses > 0 ? ` ${spousesSkippedText(skippedSpouses)}.` : ""}
                    {skippedParty > 0 ? ` ${partySkippedText(skippedParty)}.` : ""}
                  </>
                )}
              </SheetDescription>
            </SheetHeader>
            <Field label="Tavolo" error={tableError}>
              {(control) => (
                <NativeSelect
                  {...control}
                  value={tableId}
                  onChange={(event) => setTableId(event.target.value)}
                >
                  <option value="" disabled>
                    Scegli un tavolo
                  </option>
                  {tables.map((table) => (
                    <option key={table.id} value={table.id}>
                      {table.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <SheetFooter>
              <Button
                type="button"
                disabled={busy || nobodySeats}
                onClick={() => {
                  if (tableId === "") return setTableError("Scegli un tavolo.");
                  setTableError(undefined);
                  void onAssignTable?.(tableId).then((ok) => {
                    if (ok) {
                      setSeating(false);
                      setTableId("");
                    }
                  });
                }}
              >
                {busy ? "Un attimo…" : "Assegna"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setSeating(false)}>
                Annulla
              </Button>
            </SheetFooter>
          </PanelContent>
        </Sheet>
      </div>
    </>
  );
}
