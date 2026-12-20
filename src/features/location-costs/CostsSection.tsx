"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { MoneyInput } from "@/components/MoneyInput";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import {
  MAX_COST_ITEMS,
  MAX_QUANTITY,
  doubleCountText,
  itemsSummary,
  pricesSummary,
  type CostItem,
  type CostKind,
  type PartyPrices,
  type PerPersonPrices,
} from "@/domain/location-costs";
import {
  hasAlsoPartyRow,
  lenientCosts,
  newCostRow,
  rowForKind,
  rowLiveText,
  type CostRowForm,
  type CostsErrors,
  type CostsFormState,
  type PriceField,
  type RowField,
} from "./cost-form";

/** The debounce of the live total: it is announced on pause, never at every key (QA-12). */
export const LIVE_TOTAL_MS = 800;

type LiveCosts = {
  prices: PerPersonPrices;
  partyPrices: PartyPrices;
  operatorPriceCents: number | null;
  items: CostItem[];
};

/** What `readOnly` shows: the stored values (old schema). No party price exists there. */
type StoredCosts = { prices: PerPersonPrices; items: CostItem[] };

/**
 * "Costi" of the location sheet: per-person prices and up to 30 other costs (AC1, AC2). The parent
 * owns the text state and the single "Salva"; nothing is saved here. `renderTotal` draws the live
 * total from the costs that can be read so far.
 */
export function CostsSection({
  state,
  onChange,
  errors,
  renderTotal,
  liveText,
  readOnly,
  partyReady = false,
  partyCostsReady = false,
  partyPeople = 0,
  operatorsReady = false,
  operators = 0,
}: {
  state: CostsFormState;
  onChange: (next: CostsFormState) => void;
  errors: CostsErrors;
  renderTotal: (live: LiveCosts) => ReactNode;
  /** What a screen reader hears when the total changes: only the total and its state. */
  liveText: (live: LiveCosts) => string;
  /** Old schema: show what is stored, no fields (the migration is missing). */
  readOnly?: StoredCosts;
  /** The party columns exist: "Prezzo party a persona" is shown. Below it nothing party appears. */
  partyReady?: boolean;
  /** The schema knows `alsoParty` (probe): the switch "Conta anche chi viene solo al party" is shown. */
  partyCostsReady?: boolean;
  /** People who come only to the party in the number the estimates use (AC12, AC17). */
  partyPeople?: number;
  /** The operators migration is there: "Prezzo operatori" is shown. Below it nothing about operators. */
  operatorsReady?: boolean;
  /** The counted operators (N): the hint and the double-count notice (AC6, AC7). */
  operators?: number;
}) {
  const uid = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const focusRef = useRef<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const focusAfterRender = (target: string) => {
    focusRef.current = target;
    setFocusTick((tick) => tick + 1);
  };
  const [announce, setAnnounce] = useState("");
  const [shown, setShown] = useState<LiveCosts>(() => lenientCosts(state));

  // Rows whose kind changed since `errors` was produced: their old errors no longer apply (DES-1).
  const [dropped, setDropped] = useState<{ of: CostsErrors; ids: readonly string[] }>({
    of: errors,
    ids: [],
  });
  const droppedIds = dropped.of === errors ? dropped.ids : [];

  const live = useMemo(() => lenientCosts(state), [state]);
  // Live total: after 800 ms without typing, or at once on blur (see `onBlurCapture`).
  useEffect(() => {
    const timer = setTimeout(() => setShown(live), LIVE_TOTAL_MS);
    return () => clearTimeout(timer);
  }, [live]);

  // The announcement is cleared so the same text can be announced again.
  useEffect(() => {
    if (announce === "") return;
    const timer = setTimeout(() => setAnnounce(""), 3000);
    return () => clearTimeout(timer);
  }, [announce]);

  // Focus after add/delete runs once the row is in the DOM.
  useEffect(() => {
    const target = focusRef.current;
    if (target === null) return;
    focusRef.current = null;
    if (target === "add") addRef.current?.focus();
    else document.getElementById(`${uid}-name-${target}`)?.focus();
  }, [focusTick, uid]);

  if (readOnly) {
    return (
      <section aria-labelledby={`${uid}-title`} className="flex flex-col gap-2">
        <h3 id={`${uid}-title`} className="text-base font-semibold">
          Costi
        </h3>
        <p className="text-muted-foreground text-sm">Per ora i costi si possono solo leggere.</p>
        <p className="text-sm break-words">{pricesSummary(readOnly.prices)}</p>
        <p className="text-sm break-words">
          {readOnly.items.length > 0 ? itemsSummary(readOnly.items) : "Nessun costo"}
        </p>
      </section>
    );
  }

  const setPrice = (field: PriceField, text: string) => onChange({ ...state, [field]: text });
  const setRow = (id: string, patch: Partial<CostRowForm>) =>
    onChange({
      ...state,
      rows: state.rows.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    });
  const atLimit = state.rows.length >= MAX_COST_ITEMS;
  // One notice per sheet (AC6, D5): operators counted and/or people only at the party.
  const doubleCount = doubleCountText(operatorsReady ? operators : 0, partyReady ? partyPeople : 0);

  function add() {
    if (atLimit) return;
    const row = newCostRow();
    onChange({ ...state, rows: [...state.rows, row] });
    focusAfterRender(row.id);
  }

  function remove(index: number) {
    const rows = state.rows.filter((_, i) => i !== index);
    const next = rows[index];
    onChange({ ...state, rows });
    focusAfterRender(next ? next.id : "add");
    setAnnounce("Costo eliminato");
  }

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className="flex flex-col gap-4"
      onBlurCapture={() => setShown(live)}
    >
      <h3 id={`${uid}-title`} className="text-base font-semibold">
        Costi
      </h3>

      <fieldset className="flex flex-col gap-3">
        <legend className="text-base leading-6 font-semibold">Prezzo a persona</legend>
        <MoneyInput
          label="Adulti"
          value={state.adult}
          onValueChange={(text) => setPrice("adult", text)}
          {...(errors.prices.adult ? { error: errors.prices.adult } : {})}
        />
        <MoneyInput
          label="Bambini"
          value={state.child}
          onValueChange={(text) => setPrice("child", text)}
          {...(state.child.trim() === "" ? { hint: "Vuoto: come gli adulti" } : {})}
          {...(errors.prices.child ? { error: errors.prices.child } : {})}
        />
        <MoneyInput
          label="Neonati"
          value={state.infant}
          onValueChange={(text) => setPrice("infant", text)}
          {...(state.infant.trim() === "" ? { hint: "Vuoto: gratis" } : {})}
          {...(errors.prices.infant ? { error: errors.prices.infant } : {})}
        />
      </fieldset>

      {partyReady ? (
        <fieldset className="flex flex-col gap-3" aria-describedby={`${uid}-party-help`}>
          <legend className="text-base leading-6 font-semibold">Prezzo party a persona</legend>
          <p id={`${uid}-party-help`} className="text-muted-foreground text-sm">
            0 se il party non costa; vuoto se non lo so.
            {partyCostsReady
              ? " I costi a persona che contano anche chi viene solo al party si sommano al prezzo party."
              : ""}
          </p>
          <MoneyInput
            label="Adulti"
            aria-label="Prezzo party, adulti"
            value={state.partyAdult ?? ""}
            onValueChange={(text) => setPrice("partyAdult", text)}
            {...(partyPeople > 0 && (state.partyAdult ?? "").trim() === ""
              ? {
                  hint:
                    partyCostsReady && hasAlsoPartyRow(state.rows)
                      ? "Manca il prezzo party. Se è già tutto nei costi, scrivi 0."
                      : "Manca il prezzo party: senza, il totale è incompleto.",
                }
              : {})}
            {...(errors.prices.partyAdult ? { error: errors.prices.partyAdult } : {})}
          />
          <MoneyInput
            label="Bambini"
            aria-label="Prezzo party, bambini"
            value={state.partyChild ?? ""}
            onValueChange={(text) => setPrice("partyChild", text)}
            {...((state.partyChild ?? "").trim() === "" ? { hint: "Vuoto: come gli adulti" } : {})}
            {...(errors.prices.partyChild ? { error: errors.prices.partyChild } : {})}
          />
          <MoneyInput
            label="Neonati"
            aria-label="Prezzo party, neonati"
            value={state.partyInfant ?? ""}
            onValueChange={(text) => setPrice("partyInfant", text)}
            {...((state.partyInfant ?? "").trim() === "" ? { hint: "Vuoto: gratis" } : {})}
            {...(errors.prices.partyInfant ? { error: errors.prices.partyInfant } : {})}
          />
        </fieldset>
      ) : null}

      {operatorsReady ? (
        <div
          role="group"
          aria-label="Prezzo operatori"
          aria-describedby={
            operators > 0 ? `${uid}-operator-help ${uid}-operator-hint` : `${uid}-operator-help`
          }
          className="flex flex-col gap-2"
          data-testid="operator-price"
        >
          <p id={`${uid}-operator-help`} className="text-muted-foreground text-sm">
            Prezzo agevolato per fotografo, DJ e altri operatori. 0 se non si paga; vuoto se non lo
            so.
          </p>
          <MoneyInput
            label="Prezzo operatori"
            aria-label="Prezzo operatori, a persona"
            value={state.operator ?? ""}
            onValueChange={(text) => setPrice("operator", text)}
            {...(errors.prices.operator ? { error: errors.prices.operator } : {})}
          />
          {/* The slot is always there (two lines at 320 px): the text comes and goes without moving
              "Salva" under a finger that is about to tap it (QA-20). */}
          {operators > 0 ? (
            <p id={`${uid}-operator-hint`} className="text-muted-foreground min-h-10 text-sm">
              {(state.operator ?? "").trim() === ""
                ? "Manca il prezzo operatori: senza, il totale è incompleto."
                : ""}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h4 className="text-base font-semibold">Altri costi</h4>
          <p className="text-muted-foreground text-sm tabular-nums" data-testid="cost-counter">
            {state.rows.length} di {MAX_COST_ITEMS} costi
          </p>
        </div>

        {state.rows.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Nessun altro costo. Aggiungi affitto sala, open bar…
          </p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="cost-list">
            {state.rows.map((row, index) => (
              <CostCard
                key={row.id}
                uid={uid}
                row={row}
                index={index}
                partyReady={partyReady}
                partyCostsReady={partyCostsReady}
                errors={droppedIds.includes(row.id) ? {} : (errors.rows[row.id] ?? {})}
                onChange={(patch) => {
                  if (patch.kind !== undefined && !droppedIds.includes(row.id)) {
                    setDropped({ of: errors, ids: [...droppedIds, row.id] });
                  }
                  setRow(row.id, patch);
                }}
                onRemove={() => remove(index)}
              />
            ))}
          </ul>
        )}

        {errors.general ? (
          <p role="alert" tabIndex={-1} data-form-error className="text-destructive text-sm">
            {errors.general}
          </p>
        ) : null}
        <Button
          ref={addRef}
          type="button"
          variant="outline"
          className="min-h-11 self-start aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          aria-disabled={atLimit || undefined}
          aria-describedby={atLimit ? `${uid}-limit` : undefined}
          onClick={add}
        >
          Aggiungi un costo
        </Button>
        {atLimit ? (
          <p id={`${uid}-limit`} className="text-muted-foreground text-sm">
            Hai raggiunto il massimo di {MAX_COST_ITEMS} costi
          </p>
        ) : null}
        {/* One notice per sheet, never per row (AC17, D5): only with party people and a per-unit cost. */}
        {doubleCount && state.rows.some((row) => row.kind === "per_unit") ? (
          <Alert role="status" data-testid="party-double-count">
            <Info aria-hidden className="size-5" />
            <AlertDescription>{doubleCount}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      <div data-testid="total-view">{renderTotal(shown)}</div>
      {/* Only the total text is live: "Cambia" and "Mostra il calcolo" are not re-read. */}
      <p role="status" aria-live="polite" className="sr-only" data-testid="live-total">
        {liveText(shown)}
      </p>
      <p role="status" className="sr-only" data-testid="cost-announcer">
        {announce}
      </p>
    </section>
  );
}

function CostCard({
  uid,
  row,
  index,
  partyReady,
  partyCostsReady,
  errors,
  onChange,
  onRemove,
}: {
  uid: string;
  row: CostRowForm;
  index: number;
  partyReady: boolean;
  partyCostsReady: boolean;
  errors: Partial<Record<RowField, string>>;
  onChange: (patch: Partial<CostRowForm>) => void;
  onRemove: () => void;
}) {
  const nameId = `${uid}-name-${row.id}`;
  const alsoPartyId = `${uid}-also-party-${row.id}`;
  const kindErrorId = `${uid}-kind-error-${row.id}`;
  const quantityId = `${uid}-quantity-${row.id}`;
  const quantityDescribedBy =
    [
      errors.quantity ? `${quantityId}-error` : null,
      row.quantity.trim() === "" ? `${quantityId}-hint` : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;
  const liveRow = rowLiveText(row);
  const label = row.name.trim() === "" ? "senza nome" : row.name.trim();
  return (
    <li
      aria-label={`Costo ${index + 1}: ${label}`}
      className="border-border flex flex-col gap-3 rounded-lg border p-3"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={nameId}>Nome</Label>
        <Input
          id={nameId}
          value={row.name}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        {errors.name ? (
          <p id={`${nameId}-error`} className="text-destructive text-sm">
            {errors.name}
          </p>
        ) : null}
      </div>

      <fieldset className="flex flex-col gap-1">
        <legend id={`${nameId}-kind`} className="text-base leading-6 font-semibold">
          Come si paga
        </legend>
        <RadioGroup
          value={row.kind}
          aria-labelledby={`${nameId}-kind`}
          aria-invalid={errors.kind ? true : undefined}
          aria-describedby={errors.kind ? kindErrorId : undefined}
          onValueChange={(kind) => onChange(rowForKind(kind as CostKind))}
          className="sm:grid-cols-3"
        >
          {(
            [
              ["per_person", "A persona"],
              ["one_off", "Una volta sola"],
              ["per_unit", "A quantità"],
            ] as const
          ).map(([kind, text]) => (
            <Label
              key={kind}
              htmlFor={`${uid}-${row.id}-${kind}`}
              className="flex min-h-11 items-center gap-2"
            >
              <RadioGroupItem value={kind} id={`${uid}-${row.id}-${kind}`} />
              {text}
            </Label>
          ))}
        </RadioGroup>
        {errors.kind ? (
          <p id={kindErrorId} className="text-destructive text-sm">
            {errors.kind}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-3 md:grid-cols-2">
        <MoneyInput
          label={row.kind === "per_unit" ? "Prezzo unitario" : "Importo"}
          value={row.amount}
          onValueChange={(amount) => onChange({ amount })}
          {...(row.kind === "per_unit" && row.amount.trim() === ""
            ? { hint: "Per ogni unità, ad esempio 40" }
            : {})}
          {...(errors.amount ? { error: errors.amount } : {})}
        />
        {row.kind === "per_person" ? (
          <MoneyInput
            label="Importo bambini"
            value={row.childAmount}
            onValueChange={(childAmount) => onChange({ childAmount })}
            {...(row.childAmount.trim() === "" ? { hint: "Vuoto: come gli adulti" } : {})}
            {...(errors.childAmount ? { error: errors.childAmount } : {})}
          />
        ) : null}
        {row.kind === "per_unit" ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={quantityId}>Quantità</Label>
            <Input
              id={quantityId}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              className="tabular-nums"
              value={row.quantity}
              aria-invalid={errors.quantity ? true : undefined}
              aria-describedby={quantityDescribedBy}
              onChange={(event) => onChange({ quantity: event.target.value })}
            />
            {row.quantity.trim() === "" ? (
              <p id={`${quantityId}-hint`} className="text-muted-foreground text-sm">
                Un numero da 0 a {MAX_QUANTITY}
              </p>
            ) : null}
            {errors.quantity ? (
              <p id={`${quantityId}-error`} className="text-destructive text-sm">
                {errors.quantity}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      {liveRow ? (
        <p className="text-sm break-words tabular-nums" data-testid="unit-row-total">
          {liveRow}
        </p>
      ) : null}
      {row.kind === "per_person" ? (
        <p className="text-muted-foreground text-sm">
          Conta adulti e bambini, non i neonati.
          {partyCostsReady
            ? " Conta chi viene a tutto; con l'interruttore anche chi viene solo al party."
            : partyReady
              ? " Conta solo chi viene a tutto."
              : ""}
        </p>
      ) : null}
      {row.kind === "per_unit" ? (
        <p className="text-muted-foreground text-sm">Non cambia con il numero di persone.</p>
      ) : null}
      {row.kind === "per_person" && partyCostsReady ? (
        <Label htmlFor={alsoPartyId} className="flex min-h-11 items-center gap-3">
          <Switch
            id={alsoPartyId}
            checked={row.alsoParty}
            aria-label={`Conta anche chi viene solo al party: ${row.name.trim() === "" ? `costo ${index + 1}` : row.name.trim()}`}
            aria-describedby={`${alsoPartyId}-help`}
            onCheckedChange={(alsoParty) => onChange({ alsoParty })}
          />
          <span className="flex flex-col">
            <span>Conta anche chi viene solo al party</span>
            <span
              id={`${alsoPartyId}-help`}
              className="text-muted-foreground text-sm font-normal break-words"
            >
              Stesso importo, anche per i bambini. Neonati mai.
            </span>
          </span>
        </Label>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={`${uid}-inc-${row.id}`} className="flex min-h-11 items-center gap-3">
          <Switch
            id={`${uid}-inc-${row.id}`}
            checked={row.included}
            onCheckedChange={(included) => onChange({ included })}
          />
          <span className="flex flex-col">
            <span>Contalo nel totale</span>
            {row.included ? null : (
              <span className="text-muted-foreground text-sm font-normal">Solo se lo vuoi</span>
            )}
          </span>
        </Label>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          aria-label={`Elimina ${row.name.trim() === "" ? `costo ${index + 1}` : row.name.trim()}`}
          onClick={onRemove}
        >
          Elimina
        </Button>
      </div>
    </li>
  );
}
