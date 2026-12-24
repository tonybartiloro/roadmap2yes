"use client";

import { useEffect, useRef, useState } from "react";
import { ConflictDialog, type FieldLabels } from "@/components/ConflictDialog";
import { scenarioDateText } from "@/components/DateScenarioList";
import { DateField } from "@/components/DateField";
import { MonthYearField } from "@/components/MonthYearField";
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
import {
  headCount,
  resolvePeople,
  type PartyPrices,
  type People,
  type PerPersonPrices,
} from "@/domain/location-costs";
import type { PlainDate } from "@/lib/dates/plain-date";
import {
  costsToFormState,
  EMPTY_COSTS,
  liveTotalText,
  parseCosts,
  type CostsErrors,
  type CostsFormState,
} from "@/features/location-costs/cost-form";
import { CostsSection } from "@/features/location-costs/CostsSection";
import { computeFor, EstimateSummary } from "@/features/location-costs/EstimateSummary";
import type { EstimateContext } from "@/features/location-costs/types";
import {
  DATE_OPTION_FIELD_LABELS,
  formatConflictValue,
  OPTION_FIELD_LABELS,
  SCENARIO_FIELD_LABELS,
} from "./field-labels";
import { Field, NativeSelect, Textarea } from "./form-bits";
import {
  defaultScenarioTitle,
  DESIRED_DATE,
  earlierThanDesired,
  EARLIER_THAN_DESIRED,
  EMPTY_OPTION_FORM,
  optionToFormValues,
  parseOptionForm,
  parseScenarioForm,
  scenarioToFormValues,
  type FormErrors,
  type OptionFormField,
  type OptionFormValues,
  type ScenarioFormValues,
} from "./model";
import type {
  ActionResult,
  ConflictInfo,
  LocationChoice,
  OptionInput,
  OptionView,
  ScenarioInput,
  VersionedResult,
} from "./types";

export interface OptionFormApi {
  addOption(input: {
    decisionId: string;
    option: OptionInput;
    scenario: ScenarioInput | null;
  }): Promise<ActionResult<{ optionId: string }>>;
  updateOption(input: {
    optionId: string;
    version: number;
    option: OptionInput;
    /** True when the list the sheet started from (or the conflict row) has an "A quantità" cost. */
    unitCostsSeen?: boolean;
    /** True when the list the sheet started from (or the conflict row) has a cost "also party" (R-17). */
    partyCostsSeen?: boolean;
  }): Promise<VersionedResult>;
  updateScenario(input: {
    scenarioId: string;
    version: number;
    scenario: ScenarioInput;
    locationOnly?: boolean;
  }): Promise<VersionedResult>;
}

type Step =
  | {
      entity: "option";
      optionId: string;
      version: number;
      option: OptionInput;
      unitCostsSeen: boolean;
      partyCostsSeen: boolean;
    }
  | {
      entity: "scenario";
      scenarioId: string;
      version: number;
      scenario: ScenarioInput;
      locationOnly: boolean;
    };

interface PendingConflict {
  steps: Step[];
  info: ConflictInfo;
}

const EMPTY_SCENARIO: ScenarioFormValues = {
  kind: "fixed",
  date: "",
  from: null,
  to: null,
  locationId: "",
};

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function sameOption(option: OptionView, input: OptionInput): boolean {
  return (
    option.title === input.title &&
    option.comune === input.comune &&
    option.link === input.link &&
    option.notes === input.notes &&
    // Key order is fixed by the types, so JSON.stringify is a faithful comparison.
    JSON.stringify(option.pricePerPerson) === JSON.stringify(input.pricePerPerson) &&
    // Omitted = the party columns are left alone (dates, old schema): nothing to compare.
    (input.partyPricePerPerson === undefined ||
      JSON.stringify(option.partyPricePerPerson ?? NO_PRICES) ===
        JSON.stringify(input.partyPricePerPerson)) &&
    // Same for the operator price: omitted = left alone; `null` ≠ 0 (cleared vs free).
    (input.operatorPriceCents === undefined ||
      (option.operatorPriceCents ?? null) === input.operatorPriceCents) &&
    JSON.stringify(option.costItems) === JSON.stringify(input.costItems) &&
    sameList(option.pros, input.pros) &&
    sameList(option.cons, input.cons)
  );
}

/** Context when the page gave none (numbers unreadable): the total says "Numero non disponibile". */
const NO_CONTEXT: EstimateContext = { setting: null, counts: null, band: null, writesReady: true };

const NO_PRICES: PerPersonPrices = { adultCents: null, childCents: null, infantCents: null };
const NO_PEOPLE: People = { adults: 0, children: 0, infants: 0 };
const NO_COST_ERRORS: CostsErrors = { prices: {}, rows: {} };

const hasUnitCost = (items: unknown): boolean =>
  Array.isArray(items) &&
  items.some((item) => (item as { kind?: unknown } | null)?.kind === "per_unit");

/** A cost that counts the party-only people (`alsoParty: true`), in the sheet's list or a raw row. */
const hasPartyCost = (items: unknown): boolean =>
  Array.isArray(items) &&
  items.some((item) => (item as { alsoParty?: unknown } | null)?.alsoParty === true);

function sameScenario(option: OptionView, input: ScenarioInput): boolean {
  const s = option.scenario;
  return (
    !!s &&
    s.kind === input.kind &&
    s.dateFrom === input.dateFrom &&
    s.dateTo === input.dateTo &&
    s.locationOptionId === input.locationOptionId
  );
}

/**
 * Add or edit an option (AC17, AC60): a location with name, comune, link, costs (`CostsSection`),
 * notes and pros/cons, or a date (fixed or period) optionally linked to a candidate location.
 * Editing uses optimistic concurrency: a newer version opens the conflict dialog (AC40) and
 * nothing is overwritten silently. Mount with `key` so the fields start from the right values.
 */
export function OptionFormSheet({
  open,
  onOpenChange,
  decision,
  option,
  locationChoices,
  costContext = null,
  estimateWriterName = null,
  meName = "Tu",
  partnerName,
  api,
  onSaved,
  onStale,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  decision: { id: string; type: string; status: "open" | "taken" };
  /** `null` to add a new one. */
  option: OptionView | null;
  locationChoices: readonly LocationChoice[];
  /** People numbers and `writesReady` for the costs (`view.locationCosts?.context`). */
  costContext?: EstimateContext | null;
  /** Who changed the people number last (`view.locationCosts?.estimateWriterName`). */
  estimateWriterName?: string | null;
  meName?: string;
  partnerName: string;
  api: OptionFormApi;
  onSaved: (message: string) => void;
  /** The other version must be reloaded (conflict cancelled). */
  onStale: () => void;
}) {
  const isDate = decision.type === "date";
  const isLocation = decision.type === "location";
  const editing = option !== null;
  const dateLocked = editing && isDate && decision.status === "taken";

  const [values, setValues] = useState<OptionFormValues>(
    option ? optionToFormValues(option) : EMPTY_OPTION_FORM,
  );
  const [scenario, setScenario] = useState<ScenarioFormValues>(
    option?.scenario ? scenarioToFormValues(option.scenario) : EMPTY_SCENARIO,
  );
  const writesReady = costContext?.writesReady ?? true;
  // The party price exists only with the party columns; below it the sheet is as it was.
  const partyReady = writesReady && costContext?.partyReady === true;
  // The switch "Conta anche chi viene solo al party" needs its own probe (R-17).
  const partyCostsReady = writesReady && costContext?.partyCostsReady === true;
  const partyPeople = partyReady
    ? headCount(
        resolvePeople(costContext?.setting ?? null, costContext?.counts ?? null, costContext?.band)
          .people?.party ?? NO_PEOPLE,
      )
    : 0;
  // The operator price exists only with the operators migration (`operatorsReady`, AC12).
  const operatorsReady = writesReady && costContext?.operatorsReady === true;
  const operatorCount = operatorsReady ? (costContext?.operators ?? 0) : 0;
  const [costs, setCosts] = useState<CostsFormState>(
    option
      ? costsToFormState(
          option.pricePerPerson,
          option.costItems,
          option.partyPricePerPerson,
          option.operatorPriceCents ?? null,
        )
      : EMPTY_COSTS,
  );
  const [costErrors, setCostErrors] = useState<CostsErrors>(NO_COST_ERRORS);
  const formRef = useRef<HTMLFormElement>(null);
  const [focusToken, setFocusToken] = useState(0);
  // After a refused Salva the first invalid field takes the focus (design: Accessibility).
  useEffect(() => {
    if (focusToken === 0) return;
    const first = formRef.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"], [data-form-error]',
    );
    (first?.getAttribute("role") === "radiogroup"
      ? first.querySelector<HTMLElement>('[role="radio"]')
      : first
    )?.focus();
  }, [focusToken]);
  const [errors, setErrors] = useState<FormErrors<OptionFormField | "date" | "period">>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [outdated, setOutdated] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState<PendingConflict | null>(null);

  const setField = (field: OptionFormField, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  async function exec(step: Step): Promise<VersionedResult> {
    return step.entity === "option"
      ? api.updateOption({
          optionId: step.optionId,
          version: step.version,
          option: step.option,
          unitCostsSeen: step.unitCostsSeen,
          partyCostsSeen: step.partyCostsSeen,
        })
      : api.updateScenario({
          scenarioId: step.scenarioId,
          version: step.version,
          scenario: step.scenario,
          locationOnly: step.locationOnly,
        });
  }

  async function run(steps: Step[]) {
    setPending(true);
    setFormError(null);
    setOutdated(null);
    for (const [index, step] of steps.entries()) {
      const result = await exec(step);
      if (result.ok) continue;
      setPending(false);
      if (result.code === "conflict" && "conflict" in result) {
        setConflict({ steps: steps.slice(index), info: result.conflict });
      } else if (result.code === "cost_items_outdated") {
        // In the costs section, above "Salva", first thing focused; the sheet stays as written.
        setOutdated(result.message);
        setFocusToken((token) => token + 1);
      } else {
        setFormError(result.message);
      }
      return;
    }
    setPending(false);
    onSaved("Modifiche salvate.");
    onOpenChange(false);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    const optionForm = parseOptionForm(
      isDate ? { ...EMPTY_OPTION_FORM, title: values.title, notes: values.notes } : values,
      !isDate,
    );
    const scenarioForm = isDate && !dateLocked ? parseScenarioForm(scenario) : null;
    const costsForm = isLocation && writesReady ? parseCosts(costs) : null;
    const nextErrors: FormErrors<OptionFormField | "date" | "period"> = {
      ...(optionForm.ok ? {} : optionForm.errors),
      ...(scenarioForm && !scenarioForm.ok ? scenarioForm.errors : {}),
    };
    if (Object.keys(nextErrors).length > 0 || !optionForm.ok || (costsForm && !costsForm.ok)) {
      setErrors(nextErrors);
      setOutdated(null);
      setCostErrors(costsForm && !costsForm.ok ? costsForm.errors : NO_COST_ERRORS);
      setFocusToken((token) => token + 1);
      return;
    }
    setErrors({});
    setCostErrors(NO_COST_ERRORS);
    // Dates carry no costs; on the old schema the stored values go back untouched (no write).
    const prices = costsForm?.ok ? costsForm.prices : (option?.pricePerPerson ?? NO_PRICES);
    const costItems = costsForm?.ok ? costsForm.items : (option?.costItems ?? []);
    // Sent only with the party columns, and only for a location whose costs were read (T12).
    const partyField: { partyPricePerPerson?: PartyPrices } =
      partyReady && costsForm?.ok ? { partyPricePerPerson: costsForm.partyPrices } : {};
    // Same for the operator price: sent only with `operatorsReady` (`null` clears it, 0 stays 0).
    const operatorField: { operatorPriceCents?: number | null } =
      operatorsReady && costsForm?.ok ? { operatorPriceCents: costsForm.operatorPriceCents } : {};

    const locationOptionId = scenario.locationId === "" ? null : scenario.locationId;
    let scenarioInput: ScenarioInput | null = null;
    if (isDate) {
      if (scenarioForm && scenarioForm.ok) scenarioInput = scenarioForm.input;
      else if (option?.scenario) {
        scenarioInput = {
          kind: option.scenario.kind,
          dateFrom: option.scenario.dateFrom,
          dateTo: option.scenario.dateTo,
          locationOptionId,
        };
      }
    }

    if (!editing) {
      setPending(true);
      const title =
        optionForm.input.title === "" && scenarioInput
          ? defaultScenarioTitle(scenarioInput)
          : optionForm.input.title;
      const result = await api.addOption({
        decisionId: decision.id,
        option: {
          ...optionForm.input,
          title,
          pricePerPerson: prices,
          ...partyField,
          ...operatorField,
          costItems,
        },
        scenario: scenarioInput,
      });
      setPending(false);
      if (result.ok) {
        onSaved(isDate ? "Data aggiunta." : "Opzione aggiunta.");
        onOpenChange(false);
      } else {
        setFormError(result.message);
      }
      return;
    }

    // Editing: one step per changed row, never a write for an untouched one.
    const steps: Step[] = [];
    const nextOption: OptionInput = isDate
      ? {
          title:
            optionForm.input.title === "" && scenarioInput
              ? defaultScenarioTitle(scenarioInput)
              : optionForm.input.title,
          comune: option.comune,
          link: option.link,
          notes: optionForm.input.notes,
          pros: option.pros,
          cons: option.cons,
          pricePerPerson: option.pricePerPerson,
          costItems: option.costItems,
        }
      : { ...optionForm.input, pricePerPerson: prices, ...partyField, ...operatorField, costItems };
    if (!sameOption(option, nextOption)) {
      steps.push({
        entity: "option",
        optionId: option.id,
        version: option.version,
        option: nextOption,
        unitCostsSeen: hasUnitCost(option.costItems),
        partyCostsSeen: hasPartyCost(option.costItems),
      });
    }
    if (isDate && option.scenario && scenarioInput && !sameScenario(option, scenarioInput)) {
      steps.push({
        entity: "scenario",
        scenarioId: option.scenario.id,
        version: option.scenario.version,
        scenario: scenarioInput,
        locationOnly: dateLocked,
      });
    }
    if (steps.length === 0) {
      onOpenChange(false);
      return;
    }
    await run(steps);
  }

  const conflictFirst = conflict?.steps[0];
  const conflictLabels: FieldLabels =
    conflictFirst?.entity === "scenario"
      ? SCENARIO_FIELD_LABELS
      : isDate
        ? DATE_OPTION_FIELD_LABELS
        : OPTION_FIELD_LABELS;

  function conflictMine(): Record<string, unknown> {
    if (!conflictFirst) return {};
    return conflictFirst.entity === "option"
      ? { ...conflictFirst.option }
      : {
          kind: conflictFirst.scenario.kind,
          dateFrom: conflictFirst.scenario.dateFrom,
          dateTo: conflictFirst.scenario.dateTo,
          locationOptionId: conflictFirst.scenario.locationOptionId,
        };
  }

  const currentVersion = conflict?.info.current?.["version"];
  const periodPreview = scenario.kind === "period" ? parseScenarioForm(scenario) : null;

  return (
    <>
      <Sheet open={open} onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}>
        <SheetContent side="bottom" className="md:mx-auto md:max-w-xl">
          <SheetHeader>
            <SheetTitle>
              {editing ? "Modifica" : isDate ? "Aggiungi una data" : "Aggiungi un'opzione"}
            </SheetTitle>
            <SheetDescription>
              {isDate
                ? "Una data fissa o un periodo. Puoi collegarla a una location candidata."
                : "Pochi campi bastano: potrai completare il resto più avanti."}
            </SheetDescription>
          </SheetHeader>

          <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
            {Object.keys(errors).length > 0 ||
            Object.keys(costErrors.prices).length > 0 ||
            Object.keys(costErrors.rows).length > 0 ||
            costErrors.general ? (
              <p role="alert" className="text-destructive text-base">
                Controlla i campi segnati: ce n&apos;è almeno uno da sistemare.
              </p>
            ) : null}

            {isDate ? (
              <>
                {dateLocked && option?.scenario ? (
                  <div className="flex flex-col gap-1">
                    <p className="font-semibold tabular-nums">
                      {scenarioDateText({
                        id: option.id,
                        label: option.title,
                        kind: option.scenario.kind,
                        dateFrom: option.scenario.dateFrom,
                        ...(option.scenario.dateTo ? { dateTo: option.scenario.dateTo } : {}),
                      })}
                    </p>
                    <p className="text-muted-foreground text-sm">
                      La data è scelta: per cambiarla riapri la scelta. Puoi ancora cambiare la
                      location collegata.
                    </p>
                  </div>
                ) : (
                  <>
                    <fieldset className="flex flex-col gap-2">
                      <legend className="text-base leading-6 font-semibold">
                        Che tipo di data?
                      </legend>
                      <RadioGroup
                        value={scenario.kind}
                        onValueChange={(kind) =>
                          setScenario((current) => ({
                            ...current,
                            kind: kind as "fixed" | "period",
                          }))
                        }
                        className="grid-cols-2"
                      >
                        {(
                          [
                            ["fixed", "Data fissa"],
                            ["period", "Periodo"],
                          ] as const
                        ).map(([kind, label]) => (
                          <div key={kind} className="flex min-h-11 items-center gap-2">
                            <RadioGroupItem value={kind} id={`kind-${kind}`} />
                            <Label htmlFor={`kind-${kind}`}>{label}</Label>
                          </div>
                        ))}
                      </RadioGroup>
                    </fieldset>
                    {scenario.kind === "fixed" ? (
                      <DateField
                        label="Data"
                        value={scenario.date}
                        onChange={(date: PlainDate | "") =>
                          setScenario((current) => ({ ...current, date }))
                        }
                        softMin={DESIRED_DATE}
                        softMinMessage={EARLIER_THAN_DESIRED}
                        {...(errors.date ? { error: errors.date } : {})}
                      />
                    ) : (
                      <>
                        <MonthYearField
                          legend="Dal mese"
                          value={scenario.from}
                          onChange={(from) => setScenario((current) => ({ ...current, from }))}
                          minYear={new Date().getFullYear()}
                          maxYear={new Date().getFullYear() + 8}
                          {...(errors.period ? { error: errors.period } : {})}
                        />
                        <MonthYearField
                          legend="Al mese"
                          value={scenario.to}
                          onChange={(to) => setScenario((current) => ({ ...current, to }))}
                          minYear={new Date().getFullYear()}
                          maxYear={new Date().getFullYear() + 8}
                        />
                        {periodPreview?.ok ? (
                          <p className="text-muted-foreground text-sm">
                            Per le scadenze useremo il primo giorno:{" "}
                            {scenarioDateText({
                              id: "preview",
                              label: "",
                              kind: "period",
                              dateFrom: periodPreview.input.dateFrom,
                              dateTo: periodPreview.input.dateTo ?? periodPreview.input.dateFrom,
                            })}
                            .
                          </p>
                        ) : null}
                        {periodPreview?.ok && earlierThanDesired(periodPreview.input.dateFrom) ? (
                          <p className="text-warning text-sm">{EARLIER_THAN_DESIRED}</p>
                        ) : null}
                      </>
                    )}
                  </>
                )}

                <Field
                  label="Collegata a una location (facoltativo)"
                  hint={
                    locationChoices.length === 0
                      ? "Nessuna location candidata: aggiungine una da Data e location > Location."
                      : "Il collegamento è solo un'indicazione: scegliere la data non sceglie la location."
                  }
                >
                  {(control) => (
                    <NativeSelect
                      {...control}
                      value={scenario.locationId}
                      onChange={(event) =>
                        setScenario((current) => ({ ...current, locationId: event.target.value }))
                      }
                    >
                      <option value="">Nessuna</option>
                      {locationChoices.map((choice) => (
                        <option key={choice.id} value={choice.id}>
                          {choice.title}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>

                <Field
                  label="Etichetta (facoltativa)"
                  hint="Se la lasci vuota usiamo la data."
                  error={errors.title}
                >
                  {(control) => (
                    <Input
                      {...control}
                      value={values.title}
                      maxLength={120}
                      onChange={(event) => setField("title", event.target.value)}
                    />
                  )}
                </Field>
                <Field label="Note" error={errors.notes}>
                  {(control) => (
                    <Textarea
                      {...control}
                      value={values.notes}
                      onChange={(event) => setField("notes", event.target.value)}
                    />
                  )}
                </Field>
              </>
            ) : (
              <>
                <Field label="Nome" error={errors.title}>
                  {(control) => (
                    <Input
                      {...control}
                      value={values.title}
                      maxLength={120}
                      required
                      aria-required="true"
                      onChange={(event) => setField("title", event.target.value)}
                    />
                  )}
                </Field>
                <Field label="Comune" error={errors.comune}>
                  {(control) => (
                    <Input
                      {...control}
                      value={values.comune}
                      maxLength={80}
                      onChange={(event) => setField("comune", event.target.value)}
                    />
                  )}
                </Field>
                <Field label="Link" error={errors.link} hint="Un indirizzo che inizia con https://">
                  {(control) => (
                    <Input
                      {...control}
                      type="url"
                      inputMode="url"
                      value={values.link}
                      onChange={(event) => setField("link", event.target.value)}
                    />
                  )}
                </Field>
                {isLocation ? (
                  <CostsSection
                    state={costs}
                    onChange={setCosts}
                    errors={
                      outdated && !costErrors.general
                        ? { ...costErrors, general: outdated }
                        : costErrors
                    }
                    partyReady={partyReady}
                    partyCostsReady={partyCostsReady}
                    partyPeople={partyPeople}
                    operatorsReady={operatorsReady}
                    operators={operatorCount}
                    liveText={(live) => {
                      const { estimate, resolved, operators } = computeFor(
                        live.prices,
                        live.items,
                        costContext ?? NO_CONTEXT,
                        live.partyPrices,
                        live.operatorPriceCents,
                      );
                      return liveTotalText(estimate, resolved.people, operators);
                    }}
                    renderTotal={(live) => (
                      <EstimateSummary
                        prices={live.prices}
                        partyPrices={live.partyPrices}
                        operatorPriceCents={live.operatorPriceCents}
                        items={live.items}
                        context={costContext ?? NO_CONTEXT}
                        partnerName={partnerName}
                        meName={meName}
                        writerName={estimateWriterName}
                      />
                    )}
                    {...(writesReady
                      ? {}
                      : {
                          readOnly: {
                            prices: option?.pricePerPerson ?? NO_PRICES,
                            items: option?.costItems ?? [],
                          },
                        })}
                  />
                ) : null}
                <Field label="Pro" hint="Uno per riga." error={errors.prosText}>
                  {(control) => (
                    <Textarea
                      {...control}
                      value={values.prosText}
                      onChange={(event) => setField("prosText", event.target.value)}
                    />
                  )}
                </Field>
                <Field label="Contro" hint="Uno per riga." error={errors.consText}>
                  {(control) => (
                    <Textarea
                      {...control}
                      value={values.consText}
                      onChange={(event) => setField("consText", event.target.value)}
                    />
                  )}
                </Field>
                <Field label="Note" error={errors.notes}>
                  {(control) => (
                    <Textarea
                      {...control}
                      value={values.notes}
                      onChange={(event) => setField("notes", event.target.value)}
                    />
                  )}
                </Field>
              </>
            )}

            {formError ? (
              <p role="alert" className="text-destructive text-base">
                {formError}
              </p>
            ) : null}

            <SheetFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Un attimo…" : editing ? "Salva" : "Aggiungi"}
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
          </form>
        </SheetContent>
      </Sheet>

      {conflict ? (
        <ConflictDialog
          open
          partnerName={conflict.info.changedByName ?? partnerName}
          changedAt={conflict.info.changedAt ? new Date(conflict.info.changedAt) : new Date()}
          labels={conflictLabels}
          mine={conflictMine()}
          theirs={conflict.info.current ?? {}}
          formatValue={(field, value) =>
            field === "locationOptionId" && typeof value === "string"
              ? (locationChoices.find((choice) => choice.id === value)?.title ?? "—")
              : formatConflictValue(field, value)
          }
          saving={pending}
          onForceSave={() => {
            const [first, ...rest] = conflict.steps;
            if (!first || typeof currentVersion !== "number") {
              setConflict(null);
              setFormError("Questo elemento non c'è più: ricarico la pagina.");
              onStale();
              return;
            }
            setConflict(null);
            const current = conflict.info.current ?? {};
            const seen = hasUnitCost(current["costItems"]) || hasUnitCost(current["cost_items"]);
            const partySeen =
              hasPartyCost(current["costItems"]) || hasPartyCost(current["cost_items"]);
            const forced: Step =
              first.entity === "option"
                ? {
                    ...first,
                    version: currentVersion,
                    unitCostsSeen: first.unitCostsSeen || seen,
                    partyCostsSeen: first.partyCostsSeen || partySeen,
                  }
                : { ...first, version: currentVersion };
            void run([forced, ...rest]);
          }}
          onCancel={() => {
            setConflict(null);
            onOpenChange(false);
            onStale();
          }}
        />
      ) : null}
    </>
  );
}
