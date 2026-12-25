"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { MoneyInput } from "@/components/MoneyInput";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { MAX_QUANTITY, type CostKind, type Headcount } from "@/domain/location-costs";
import { costLine, costRowText, OPTIONAL_TEXT, type OtherCost } from "@/domain/other-costs";
import { useWrites } from "@/features/decisions/use-writes";
import { useWatching } from "@/features/location-costs/use-watching";
import { useConflict } from "@/features/budget/use-conflict";
import { Field, NativeSelect } from "@/features/decisions/form-bits";
import type { LiveCategory } from "@/features/location-costs/types";
import { createCostAction, deleteCostAction, restoreCostAction, updateCostAction } from "./actions";
import {
  COST_FIELD_LABELS,
  KIND_HELP,
  KIND_LABELS,
  costToForm,
  formatCostValue,
  liveCost,
  parseCostForm,
  valuesForKind,
  withRoles,
  type CostFormErrors,
  type CostFormValues,
} from "./sheet-form";
import { OperatorsSection } from "./OperatorsSection";
import type { CostInput, OperatorItem, VersionedResult } from "./types";

/** The debounce of the live total, as the location sheet (announced on pause, never at every key). */
const LIVE_TOTAL_MS = 800;

export type CostWithVersion = OtherCost & { readonly version: number };

const sameCost = (cost: OtherCost, input: CostInput): boolean =>
  cost.name === input.name &&
  cost.categoryId === input.categoryId &&
  cost.kind === input.kind &&
  cost.amountCents === input.amountCents &&
  cost.childAmountCents === input.childAmountCents &&
  cost.quantity === input.quantity &&
  cost.included === input.included;

/**
 * Add or edit one cost (AC2, AC3, AC13): name, category (nothing preselected), "Come si paga", the
 * fields of that kind only after it, "Contalo nel totale". Delete (with confirmation) lives at the
 * bottom of the sheet, in edit only; the toast offers "Annulla". Mount with `key`.
 */
export function OtherCostSheet({
  open,
  onOpenChange,
  cost,
  categories,
  headcount,
  partnerName,
  linked = false,
  onStale,
  onDeleted,
  onCloseFocus,
  operatorsReady = false,
  operators = [],
  operatorsLimit = 0,
  canWrite = true,
}: {
  open: boolean;
  /** The operators table exists (false = no Operatori section at all). */
  operatorsReady?: boolean;
  /** The live operators of this cost. */
  operators?: readonly OperatorItem[];
  /** `limitCount` of the wedding: live operators of live costs, optional ones included. */
  operatorsLimit?: number;
  /** `false` = read-only (budget/read only): the operators show as text. */
  canWrite?: boolean;
  /** A live Budget item comes from this cost: deleting the cost leaves it there (DES-13). */
  linked?: boolean;
  onOpenChange: (open: boolean) => void;
  /** `null` to add a new one. */
  cost: CostWithVersion | null;
  categories: readonly LiveCategory[];
  headcount: Headcount | null;
  partnerName: string;
  /** The other partner's version must be reloaded (conflict cancelled). */
  onStale: () => void;
  /** After a delete: where the focus goes (next group title or "Aggiungi un costo"). */
  onDeleted: (cost: OtherCost) => void;
  /** The sheet closed: give the focus back to what opened it. */
  onCloseFocus: () => void;
}) {
  const uid = useId();
  const { ask } = useWrites();
  const watching = useWatching();
  const [values, setValues] = useState<CostFormValues>(() => costToForm(cost, categories));
  const [errors, setErrors] = useState<CostFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [shown, setShown] = useState(values);
  // The roles of a new cost live here until the first "Salva" (D14); a failed save keeps them.
  const [roles, setRoles] = useState<string[]>([]);
  const deletedCategory = cost !== null && costToForm(cost, categories).categoryId === "";

  // A changed field drops its own error (the summary follows: it shows while any error is left).
  const set = (patch: Partial<CostFormValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key as keyof CostFormErrors];
      return next;
    });
  };

  useEffect(() => {
    const timer = setTimeout(() => setShown(values), LIVE_TOTAL_MS);
    return () => clearTimeout(timer);
  }, [values]);
  const liveText = useMemo(() => {
    const live = liveCost(shown);
    if (!live) return "";
    const row = costLine(live, headcount);
    const text = costRowText({
      cost: live,
      state: row.state,
      line: row.line,
      counted: live.included,
    });
    const prefix = `${live.name} · `;
    return text.startsWith(prefix) ? text.slice(prefix.length) : text;
  }, [shown, headcount]);

  function finish(result: VersionedResult) {
    if (result.ok) {
      toast("Costo salvato");
      onOpenChange(false);
    } else setFormError(result.message);
  }

  const conflict = useConflict({
    labels: COST_FIELD_LABELS,
    formatValue: (field, value) => formatCostValue(field, value, categories),
    partnerName,
    onResolved: finish,
    onCancel: () => {
      onOpenChange(false);
      onStale();
    },
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    const parsed = parseCostForm(values, deletedCategory);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    const { input } = parsed;
    if (!cost) {
      setPending(true);
      const created = await ask(
        `la voce di costo «${input.name}»`,
        () => createCostAction(withRoles(input, operatorsReady ? roles : [])),
        watching,
      );
      setPending(false);
      if (!created.ok) return setFormError(created.message);
      toast("Costo salvato");
      onOpenChange(false);
      return;
    }
    if (sameCost(cost, input)) return onOpenChange(false);
    const send = (version: number): Promise<VersionedResult> =>
      ask(
        `la modifica di «${cost.name}»`,
        () => updateCostAction({ ...input, id: cost.id, version }),
        watching,
      );
    setPending(true);
    const result = await send(cost.version);
    setPending(false);
    if (conflict.handle(result, { ...input }, send, `questo elemento («${cost.name}»)`)) return;
    finish(result);
  }

  async function remove() {
    if (!cost) return;
    setPending(true);
    const result = await ask(
      `la rimozione di «${cost.name}»`,
      () => deleteCostAction({ id: cost.id, version: cost.version }),
      watching,
    );
    setPending(false);
    setConfirming(false);
    if (!result.ok) return setFormError(result.message);
    const deletedVersion = result.data.version;
    toast(`«${cost.name}» è stato eliminato.`, {
      action: {
        label: "Annulla",
        onClick: async () => {
          // Always a message: the sheet is closed, a refusal is said as it is.
          const restored = await ask(
            `la voce di costo «${cost.name}»`,
            () => restoreCostAction({ id: cost.id, version: deletedVersion }),
            () => true,
          );
          if (restored.ok) toast("Costo rimesso al suo posto.");
          else toast.error(restored.message);
        },
      },
    });
    onDeleted(cost);
    onOpenChange(false);
  }

  const kind = values.kind;
  const kindErrorId = `${uid}-kind-error`;
  const hasErrors = Object.keys(errors).length > 0;
  return (
    <>
      <Sheet open={open} onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}>
        <SheetContent
          side="bottom"
          className="max-h-[92vh] overflow-y-auto md:mx-auto md:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onCloseFocus();
          }}
        >
          <SheetHeader>
            <SheetTitle>{cost ? "Modifica il costo" : "Aggiungi un costo"}</SheetTitle>
            <SheetDescription>
              Scrivilo come te lo dà il fornitore: il totale si calcola da solo.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4 px-4 pb-4">
            {hasErrors ? (
              <p role="alert" className="text-destructive text-base">
                Controlla i campi segnati: ce n&apos;è almeno uno da sistemare.
              </p>
            ) : null}

            <Field label="Nome" error={errors.name}>
              {(control) => (
                <Input
                  {...control}
                  value={values.name}
                  autoComplete="off"
                  onChange={(event) => set({ name: event.target.value })}
                />
              )}
            </Field>

            <Field
              label="Categoria"
              error={errors.categoryId}
              hint={
                deletedCategory && values.categoryId === ""
                  ? "Scegli una nuova categoria"
                  : undefined
              }
            >
              {(control) => (
                <NativeSelect
                  {...control}
                  value={values.categoryId}
                  onChange={(event) => set({ categoryId: event.target.value })}
                >
                  <option value="">Scegli una categoria</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>

            <fieldset className="flex flex-col gap-1">
              <legend id={`${uid}-kind`} className="text-base leading-6 font-semibold">
                Come si paga
              </legend>
              <RadioGroup
                value={kind}
                aria-labelledby={`${uid}-kind`}
                aria-invalid={errors.kind ? true : undefined}
                aria-describedby={errors.kind ? kindErrorId : undefined}
                onValueChange={(next) => set(valuesForKind(next as CostKind))}
              >
                {(Object.keys(KIND_LABELS) as CostKind[]).map((k) => (
                  <Label
                    key={k}
                    htmlFor={`${uid}-${k}`}
                    className="flex min-h-11 items-start gap-2"
                  >
                    <RadioGroupItem value={k} id={`${uid}-${k}`} className="mt-1" />
                    <span className="flex min-w-0 flex-col">
                      <span>{KIND_LABELS[k]}</span>
                      <span className="text-muted-foreground text-sm font-normal">
                        {KIND_HELP[k]}
                      </span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
              {errors.kind ? (
                <p id={kindErrorId} className="text-destructive text-sm">
                  {errors.kind}
                </p>
              ) : null}
            </fieldset>

            {kind !== "" ? (
              <div className="grid gap-3">
                <MoneyInput
                  label={kind === "per_unit" ? "Prezzo unitario" : "Importo"}
                  value={values.amount}
                  onValueChange={(amount) => set({ amount })}
                  {...(errors.amount ? { error: errors.amount } : {})}
                />
                {kind === "per_person" ? (
                  <MoneyInput
                    label="Bambini"
                    value={values.childAmount}
                    onValueChange={(childAmount) => set({ childAmount })}
                    {...(values.childAmount.trim() === ""
                      ? { hint: "Vuoto: come gli adulti" }
                      : {})}
                    {...(errors.childAmount ? { error: errors.childAmount } : {})}
                  />
                ) : null}
                {kind === "per_unit" ? (
                  <Field
                    label="Quantità"
                    error={errors.quantity}
                    hint={
                      values.quantity.trim() === "" ? `Un numero da 0 a ${MAX_QUANTITY}` : undefined
                    }
                  >
                    {(control) => (
                      <Input
                        {...control}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        className="tabular-nums"
                        value={values.quantity}
                        onChange={(event) => set({ quantity: event.target.value })}
                      />
                    )}
                  </Field>
                ) : null}
              </div>
            ) : null}

            <Label htmlFor={`${uid}-included`} className="flex min-h-11 items-center gap-3">
              <Switch
                id={`${uid}-included`}
                className="data-[state=unchecked]:border-muted-foreground"
                checked={values.included}
                onCheckedChange={(included) => set({ included })}
              />
              <span className="flex flex-col">
                <span>Contalo nel totale</span>
                {values.included ? null : (
                  <span className="text-muted-foreground text-sm font-normal">{OPTIONAL_TEXT}</span>
                )}
              </span>
            </Label>

            <p
              role="status"
              aria-live="polite"
              className="text-sm break-words tabular-nums"
              data-testid="cost-live-total"
            >
              {liveText}
            </p>

            {operatorsReady ? (
              <OperatorsSection
                costId={cost ? cost.id : null}
                operators={operators}
                draft={roles}
                onDraftChange={setRoles}
                limit={operatorsLimit}
                optional={!values.included}
                canWrite={canWrite}
                partnerName={partnerName}
                onStale={onStale}
              />
            ) : null}

            {formError ? (
              <p role="alert" className="text-destructive text-base">
                {formError}
              </p>
            ) : null}

            <SheetFooter className="px-0">
              <Button type="submit" disabled={pending}>
                {pending ? "Un attimo…" : "Salva"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => onOpenChange(false)}
              >
                Annulla
              </Button>
            </SheetFooter>
            {cost ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                disabled={pending}
                onClick={() => setConfirming(true)}
              >
                Elimina
              </Button>
            ) : null}
          </form>
        </SheetContent>
      </Sheet>
      <AlertDialog
        open={confirming}
        onOpenChange={(next) => (pending ? undefined : setConfirming(next))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare «{cost?.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Esce dal totale. Subito dopo puoi annullare.
              {linked ? " La voce in Soldi resta: la togli da lì." : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Annulla</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => void remove()}
            >
              {pending ? "Un attimo…" : "Elimina"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {conflict.dialog}
    </>
  );
}
