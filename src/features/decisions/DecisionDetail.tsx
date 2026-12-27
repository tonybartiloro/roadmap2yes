"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, CircleCheck, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { AddButton } from "@/components/AddButton";
import { DateScenarioList, scenarioDateText } from "@/components/DateScenarioList";
import { EmptyState } from "@/components/EmptyState";
import { formatShortDate, plural } from "@/components/format";
import { PageHeader } from "@/components/PageHeader";
import { useWatching } from "@/components/use-watching";
import { named, useWrites } from "@/components/use-writes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TRAILS } from "@/components/trails";
import { headCount, resolvePeople } from "@/domain/location-costs";
import type { PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import {
  addNoteAction,
  addOptionAction,
  chooseOptionAction,
  removeOptionAction,
  reopenDecisionAction,
  restoreOptionAction,
  setReactionAction,
  setReferenceAction,
  updateOptionAction,
  updateScenarioAction,
} from "./actions";
import { BudgetLinkControl } from "@/features/location-costs/BudgetLinkControl";
import { CostCompare } from "@/features/location-costs/CostCompare";
import { EstimateChangedHint } from "@/features/location-costs/EstimateChangedHint";
import { PeopleChange } from "@/features/location-costs/EstimateSummary";
import { ChooseSheet } from "./ChooseSheet";
import { CompareOptions } from "./CompareOptions";
import { HistoryList } from "./HistoryList";
import { useFrame } from "./frame";
import { formatEventTime, toScenarioItem } from "./model";
import { OptionCard } from "./OptionCard";
import { OptionFormSheet, type OptionFormApi } from "./OptionFormSheet";
import { ReactionButtons } from "./ReactionButtons";
import { ReferenceSheet } from "./ReferenceSheet";
import { ReopenSheet } from "./ReopenSheet";
import { StatusBadge } from "./StatusBadge";
import type { ActionResult, DecisionDetailView, OptionView, ReactionKind } from "./types";

/** Annulla toasts stay at least 8 s (design §8). */
export const UNDO_MS = 10_000;

const STALE_CODES = new Set(["version_conflict", "already_taken", "invalid_option"]);

const SHORT_TITLES: Record<string, string> = { date: "La data", location: "La location" };

type FormState = { mode: "add" } | { mode: "edit"; option: OptionView };

/**
 * Detail of a decision (design §3.5, §3.8): the question, the options as cards, "Confronta 2",
 * choose / reopen, the collapsed discarded ones and the read-only history. For the date decision
 * the cards also carry the reference actions. Inside `DecisionsShell` its parts take their place
 * in the grid of the frame.
 */
export function DecisionDetail({
  view,
  costsReady = false,
}: {
  view: DecisionDetailView;
  /** The estimated-costs table exists (FEAT-2026-013): without it there is no "Altri costi" link. */
  costsReady?: boolean;
}) {
  const router = useRouter();
  const frame = useFrame();
  const wide = frame?.wide ?? false;
  const { run, ask } = useWrites();
  const [form, setForm] = useState<FormState | null>(null);
  const [chooseFor, setChooseFor] = useState<OptionView | null>(null);
  const [referenceFor, setReferenceFor] = useState<OptionView | null>(null);
  const [reopening, setReopening] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Who is there to read an answer: a sheet closed, or the other choice shown, and it goes to a toast.
  const watching = useWatching();
  const sheetShown = useRef(false);
  useEffect(() => {
    sheetShown.current = Boolean(form || chooseFor || referenceFor || reopening);
  });
  const inSheet = () => watching() && sheetShown.current;

  const isDate = view.type === "date";
  const open = view.status === "open";
  const active = view.options.filter((o) => o.status !== "discarded");
  const discarded = view.options.filter((o) => o.status === "discarded");
  const candidates = view.options.filter((o) => o.status === "candidate");
  const chosen = view.options.find((o) => o.id === view.chosenOptionId) ?? null;
  const canSetReference = isDate && open && candidates.length >= 2;
  const comparing = compare
    .map((id) => view.options.find((o) => o.id === id))
    .filter((o): o is OptionView => o !== undefined);
  const subject = isDate ? "data" : view.type === "location" ? "location" : "scelta";

  const refresh = () => router.refresh();

  const formApi: OptionFormApi = {
    addOption: (input) =>
      ask(
        `${isDate ? "la data" : "l'opzione"} «${input.option.title}»`,
        () => addOptionAction(input),
        inSheet,
      ),
    updateOption: (input) =>
      ask(`la modifica di «${input.option.title}»`, () => updateOptionAction(input), inSheet),
    updateScenario: (input) =>
      ask(
        form?.mode === "edit" ? `la modifica di «${form.option.title}»` : "la modifica della data",
        () => updateScenarioAction(input),
        inSheet,
      ),
  };

  /** The choice changed under us: close the sheets, say so, and show the fresh page. */
  const guardStale = (what: string, result: ActionResult<unknown>) => {
    if (result.ok || !STALE_CODES.has(result.code)) return;
    if (inSheet()) toast.error(named(what, result.message));
    setChooseFor(null);
    setReopening(false);
    refresh();
  };

  async function react(option: OptionView, reaction: ReactionKind | null) {
    setBusy(option.id);
    await run(`la reazione a «${option.title}»`, () =>
      setReactionAction({ optionId: option.id, reaction }),
    );
    setBusy(null);
  }

  async function remove(option: OptionView) {
    let version = option.version;
    const removed = await run(`la rimozione di «${option.title}»`, async () => {
      const result = await removeOptionAction({ optionId: option.id, version });
      if (result.ok) version = result.data.version;
      return result;
    });
    if (!removed) return;
    setCompare((current) => current.filter((id) => id !== option.id));
    toast(`«${option.title}» è stata tolta.`, {
      duration: UNDO_MS,
      action: {
        label: "Annulla",
        onClick: async () => {
          const restored = await run(`l'opzione «${option.title}»`, () =>
            restoreOptionAction({ optionId: option.id, version }),
          );
          if (restored) toast("Rimessa tra le opzioni.");
        },
      },
    });
  }

  async function undoReference(previous: string | null) {
    const done = await run("la data di riferimento", () =>
      setReferenceAction({ optionId: previous }),
    );
    if (done) toast("Riferimento ripristinato.");
  }

  async function setReference(option: OptionView): Promise<ActionResult<unknown>> {
    const result = await ask(
      "la data di riferimento",
      () => setReferenceAction({ optionId: option.id }),
      inSheet,
    );
    if (result.ok) {
      const previous = result.data.previousOptionId;
      const when = result.data.referenceDate
        ? formatShortDate(result.data.referenceDate)
        : "questa data";
      toast(`Il riferimento ora è il ${when}.`, {
        duration: UNDO_MS,
        action: { label: "Annulla", onClick: () => undoReference(previous) },
      });
    }
    return result;
  }

  async function backToAutomatic() {
    let change: { referenceDate: PlainDate | null; previousOptionId: string | null } | undefined;
    await run("la data di riferimento", async () => {
      const result = await setReferenceAction({ optionId: null });
      if (result.ok) change = result.data;
      return result;
    });
    if (!change) return;
    const { referenceDate, previousOptionId } = change;
    const when = referenceDate ? formatShortDate(referenceDate) : "la data più vicina";
    toast(`Il riferimento ora è il ${when} (il più vicino).`, {
      duration: UNDO_MS,
      action: { label: "Annulla", onClick: () => undoReference(previousOptionId) },
    });
  }

  async function choose(option: OptionView, exactDate: PlainDate | null) {
    const what = `la scelta di «${option.title}»`;
    const result = await ask(
      what,
      () =>
        chooseOptionAction({
          decisionId: view.id,
          optionId: option.id,
          expectedVersion: view.version,
          exactDate,
        }),
      inSheet,
    );
    guardStale(what, result);
    if (result.ok) {
      setCompare([]);
      setShowCompare(false);
      toast(isDate ? "Data scelta. Le scadenze si calcolano su questa data." : "Scelta presa.");
    }
    return result;
  }

  async function reopen(reason: string) {
    const what = `la riapertura della ${subject}`;
    const result = await ask(
      what,
      () => reopenDecisionAction({ decisionId: view.id, reason, expectedVersion: view.version }),
      inSheet,
    );
    guardStale(what, result);
    if (result.ok) toast("Scelta riaperta. Il motivo è nello storico.");
    return result;
  }

  function toggleCompare(option: OptionView, selected: boolean) {
    setCompare((current) =>
      selected
        ? current.includes(option.id)
          ? current
          : [...current, option.id].slice(0, 2)
        : current.filter((id) => id !== option.id),
    );
    setShowCompare(false);
  }

  /** Three rows, so that across the cards of a computer each starts at the same height. */
  function actionsFor(option: OptionView): ReactNode {
    const isReference = view.reference?.optionId === option.id;
    const candidate = option.status === "candidate";
    const comparable = option.status !== "discarded" && active.length >= 2;
    return (
      <>
        <div className="flex flex-wrap items-start gap-2 pt-3 empty:pt-0 max-lg:empty:hidden">
          {open && candidate ? (
            <Button type="button" className="w-full lg:w-auto" onClick={() => setChooseFor(option)}>
              <Check aria-hidden className="size-4" />
              {isDate ? "Scegli questa data" : "Scegli"}
            </Button>
          ) : null}
          <ReactionButtons
            show="buttons"
            option={option}
            disabled={!open || !candidate}
            pending={busy === option.id}
            onReact={(reaction) => react(option, reaction)}
          />
        </div>
        <div className="flex flex-wrap gap-2 pt-2 empty:pt-0 max-lg:empty:hidden">
          {canSetReference && candidate && !isReference ? (
            <>
              <Button type="button" variant="outline" onClick={() => setReferenceFor(option)}>
                Imposta come riferimento
              </Button>
              <Button asChild variant="outline">
                <Link href={`/percorso?anteprima=${option.id}`}>Anteprima</Link>
              </Button>
            </>
          ) : null}
          {canSetReference && isReference && view.reference?.source === "manual" ? (
            <Button type="button" variant="outline" onClick={() => backToAutomatic()}>
              Torna automatico (il più vicino)
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-1 pt-1">
          {comparable ? (
            <label className="mr-auto flex min-h-11 items-center gap-3 text-sm lg:basis-full">
              <Checkbox
                checked={compare.includes(option.id)}
                disabled={!compare.includes(option.id) && compare.length >= 2}
                onCheckedChange={(checked) => toggleCompare(option, checked === true)}
                aria-label={`Confronta «${option.title}»`}
              />
              <span>Confronta</span>
            </label>
          ) : null}
          {/* text buttons: their padding is taken back, so icon and word meet the text above */}
          <div className="-mr-3 ml-auto flex flex-wrap lg:mr-0 lg:-ml-3">
            <Button
              type="button"
              variant="ghost"
              className="px-3"
              onClick={() => setForm({ mode: "edit", option })}
            >
              <Pencil aria-hidden className="size-4" />
              Modifica
            </Button>
            {open && candidate ? (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive px-3"
                onClick={() => remove(option)}
              >
                <Trash2 aria-hidden className="size-4" />
                Elimina
              </Button>
            ) : null}
          </div>
        </div>
      </>
    );
  }

  /** What the partners said: in the cards of a discarded or taken choice, everything. */
  function saidAbout(option: OptionView): ReactNode {
    return (
      <ReactionButtons
        show="others"
        option={option}
        disabled={!open || option.status !== "candidate"}
      />
    );
  }

  /** Names for the "Per quante persone?" dialogs; `writerName` ("Cambiato da") is the last writer. */
  const names = {
    partnerName: view.partnerName,
    meName: view.meName,
    writerName: view.locationCosts?.estimateWriterName ?? null,
  };

  /** Budget link of the CHOSEN location (DES-21): "Porta"/"Vedi nel Budget" and the changed-estimate notice. */
  function budgetFor(option: OptionView): ReactNode {
    const costs = view.locationCosts;
    if (!costs) return null;
    const link = costs.links.find((l) => l.locationOptionId === option.id) ?? null;
    // The reminder names the other live item by ITS description: its location may be deleted (AC12).
    const other = costs.links.find(
      (l) => l.locationOptionId !== option.id && l.status !== "cancelled",
    );
    return (
      <div className="flex flex-col gap-3">
        <BudgetLinkControl
          option={{
            id: option.id,
            title: option.title,
            prices: option.pricePerPerson,
            ...(option.partyPricePerPerson ? { partyPrices: option.partyPricePerPerson } : {}),
            operatorPriceCents: option.operatorPriceCents ?? null,
            costItems: option.costItems,
          }}
          link={link}
          suppliers={costs.suppliers ?? null}
          context={costs.context}
          categories={costs.categories}
          otherItemDescription={other?.description ?? null}
          partnerName={view.partnerName}
        />
        {link ? (
          <EstimateChangedHint
            place="card"
            item={link}
            option={{
              status: option.status,
              deletedAt: null,
              prices: option.pricePerPerson,
              ...(option.partyPricePerPerson ? { partyPrices: option.partyPricePerPerson } : {}),
              operatorPriceCents: option.operatorPriceCents ?? null,
              costItems: option.costItems,
            }}
            context={costs.context}
            partnerName={view.partnerName}
          />
        ) : null}
      </div>
    );
  }

  /** One card alone does not stretch over the page; more share the whole width. */
  function gridClass(count: number): string {
    return cn(
      "flex flex-col gap-3 lg:grid lg:gap-x-3 lg:gap-y-0",
      count === 1
        ? "lg:grid-cols-[minmax(0,480px)]"
        : "lg:grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))]",
    );
  }

  function renderOptions(options: readonly OptionView[], areDiscarded: boolean): ReactNode {
    if (isDate) {
      const items = options.flatMap((o) => {
        const item = toScenarioItem(o, view);
        return item ? [item] : [];
      });
      return (
        <DateScenarioList
          items={items}
          className={gridClass(items.length)}
          itemClassName={(item) =>
            cn(
              "min-w-0 lg:row-span-7 lg:mb-3 lg:grid lg:grid-rows-subgrid lg:gap-y-0",
              "lg:[&>[data-tags]:not(:empty)]:pt-2",
              item.id === view.chosenOptionId && "inset-ring-primary inset-ring-2",
            )
          }
          actionsClassName="lg:contents"
          tags={(item) =>
            item.id === view.chosenOptionId ? (
              <Badge variant="secondary" className="text-success">
                <CircleCheck aria-hidden className="size-4" />
                Data scelta
              </Badge>
            ) : null
          }
          actions={(item) => {
            const option = options.find((o) => o.id === item.id);
            if (!option) return null;
            return (
              <div className="flex w-full flex-col lg:contents">
                <div className="pt-2 break-words whitespace-pre-line empty:pt-0 max-lg:empty:hidden">
                  {option.notes}
                </div>
                <div className="pt-2 empty:pt-0 max-lg:empty:hidden">{saidAbout(option)}</div>
                {areDiscarded ? null : actionsFor(option)}
              </div>
            );
          }}
        />
      );
    }
    const shared = wide
      ? {
          procon: options.some((o) => o.pros.length + o.cons.length > 0),
          notes: options.some((o) => Boolean(o.notes)),
        }
      : undefined;
    return (
      <ul className={gridClass(options.length)}>
        {options.map((option) => (
          <OptionCard
            key={option.id}
            option={option}
            chosen={option.id === view.chosenOptionId}
            discarded={areDiscarded}
            {...(shared ? { shared } : {})}
            reactions={saidAbout(option)}
            {...(view.locationCosts
              ? {
                  costs: {
                    ...names,
                    context: view.locationCosts.context,
                    onAddCosts: (o: OptionView) => setForm({ mode: "edit", option: o }),
                  },
                }
              : {})}
            {...(!areDiscarded && option.id === view.chosenOptionId && view.status === "taken"
              ? { budget: budgetFor(option) }
              : {})}
          >
            {areDiscarded ? null : actionsFor(option)}
          </OptionCard>
        ))}
      </ul>
    );
  }

  const chosenItem = chosen ? toScenarioItem(chosen, view) : null;
  const chosenText = chosenItem ? scenarioDateText(chosenItem) : (chosen?.title ?? "");

  const count = isDate
    ? plural(active.length, "data", "date")
    : plural(active.length, "opzione", "opzioni");
  const context = view.locationCosts?.context;
  const resolved = context ? resolvePeople(context.setting, context.counts, context.band) : null;
  const people = context?.writesReady ? resolved?.people : null;
  // one instance: above the cards on a phone, under them on a computer (they already compare)
  const costCompare =
    view.locationCosts && view.options.length > 0 ? (
      <CostCompare
        options={view.options}
        context={view.locationCosts.context}
        operatorsSummary={view.locationCosts.operators}
        quiet={wide}
        {...names}
      />
    ) : null;
  const countLine =
    active.length === 0 ? null : context && resolved && people ? (
      <div className="-my-2.5">
        <PeopleChange
          context={context}
          resolved={resolved}
          text={`${count} · ${plural(headCount(people.main) + headCount(people.party), "persona", "persone")}`}
          {...names}
        />
      </div>
    ) : (
      <p className="text-muted-foreground">{count}</p>
    );
  const status = (
    <span className="lg:sr-only">
      <StatusBadge state={view.state} />
    </span>
  );

  const addLabel = isDate ? "Aggiungi una data" : "Aggiungi un'opzione";
  const add = open ? <AddButton label={addLabel} onClick={() => setForm({ mode: "add" })} /> : null;

  const compareBar =
    active.length >= 2 ? (
      <div className="flex flex-wrap items-center gap-3" data-testid="compare-bar">
        <Button
          type="button"
          variant="outline"
          disabled={comparing.length < 2}
          onClick={() => setShowCompare(true)}
        >
          Confronta 2
        </Button>
        <span className="text-muted-foreground text-sm lg:sr-only" aria-live="polite">
          {comparing.length === 2 ? "Pronte da confrontare." : "Spuntate due opzioni"}
        </span>
      </div>
    ) : null;

  const takenTitle = isDate ? `Data scelta: ${chosenText}` : `Scelta presa: ${chosen?.title}`;
  const takenBy = [view.chosenByName, view.chosenAt ? formatEventTime(view.chosenAt) : null]
    .filter(Boolean)
    .join(", ");
  const taken = view.status === "taken" && chosen !== null;
  const takenWhy = isDate ? "La data è scelta: per cambiare le scadenze riapri la scelta." : null;
  const reopenButton = (
    <Button type="button" variant="outline" onClick={() => setReopening(true)}>
      <RotateCcw aria-hidden className="size-4" />
      Riapri la scelta
    </Button>
  );
  const costsLink =
    costsReady && view.type === "location" ? (
      <Link
        href="/budget/costi"
        className="text-primary inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
      >
        Altri costi della coppia
      </Link>
    ) : null;

  return (
    <div
      className={cn(
        frame ? "contents" : "flex flex-col gap-4",
        // on a computer the frame is not there yet: not shown where it will not stay
        frame && !frame.hydrated && "lg:invisible",
      )}
      data-testid={`decision-${view.key}`}
      data-motion-column=""
    >
      <div
        className={cn(
          "flex min-w-0 flex-col gap-4",
          frame &&
            "lg:col-span-full xl:col-span-1 xl:col-start-2 xl:row-span-2 xl:row-start-2 min-[105rem]:row-span-1",
        )}
      >
        {wide ? (
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="text-section break-words">{view.question}</h2>
              <div className="flex flex-wrap items-center gap-x-3">
                {status}
                {countLine}
              </div>
              {taken ? (
                <div className="text-muted-foreground text-sm" data-testid="taken-card">
                  {/* from 1280 the choice card beside says who and when */}
                  <p className="break-words xl:sr-only">
                    <span className="font-semibold">{takenTitle}</span>
                    {takenBy ? ` · ${takenBy}` : ""}
                  </p>
                  {takenWhy ? <p>{takenWhy}</p> : null}
                </div>
              ) : null}
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
              {compareBar}
              {taken ? reopenButton : null}
              {taken ? costsLink : null}
            </div>
            {frame?.actionSlot && add ? createPortal(add, frame.actionSlot) : null}
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <PageHeader
                title={SHORT_TITLES[view.key] ?? view.question}
                trail={TRAILS["/scelte/[key]"]}
                help="/scelte"
                action={add}
                className="mb-0 md:mb-0"
              />
              {SHORT_TITLES[view.key] ? (
                <p className="text-muted-foreground break-words">{view.question}</p>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                {status}
                {countLine}
              </div>
            </div>
            {taken ? (
              <div
                className="bg-card shadow-card flex flex-col gap-1 rounded-lg p-4"
                data-testid="taken-card"
              >
                <p className="inline-flex items-center gap-2 font-semibold break-words">
                  <CircleCheck aria-hidden className="text-success size-5 shrink-0" />
                  <span className="min-w-0">{takenTitle}</span>
                </p>
                {takenBy ? <p className="text-muted-foreground text-sm">{takenBy}</p> : null}
                {takenWhy ? <p>{takenWhy}</p> : null}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  {costsLink}
                  {reopenButton}
                </div>
              </div>
            ) : null}
          </>
        )}

        {isDate && open && view.options.length > 0 ? (
          <div className="text-muted-foreground flex flex-col gap-1" data-testid="reference-help">
            <p>
              Il riferimento è la data su cui calcoliamo le scadenze. Resta provvisorio finché non
              scegliete.
            </p>
            {candidates.length > 1 && view.reference?.source === "automatic" ? (
              <p>Il più vicino: lo usiamo per non farti arrivare tardi.</p>
            ) : null}
            <details>
              <summary className="text-primary min-h-11 cursor-pointer py-2 underline underline-offset-4">
                Cos&apos;è?
              </summary>
              <dl className="flex flex-col gap-1 pb-2">
                <div>
                  <dt className="inline font-semibold">Riferimento: </dt>
                  <dd className="inline">la data su cui il Percorso calcola le scadenze.</dd>
                </div>
                <div>
                  <dt className="inline font-semibold">Provvisorio: </dt>
                  <dd className="inline">finché la data non è scelta.</dd>
                </div>
                <div>
                  <dt className="inline font-semibold">Definitivo: </dt>
                  <dd className="inline">dopo che avete scelto la data.</dd>
                </div>
                <div>
                  <dt className="inline font-semibold">Anteprima: </dt>
                  <dd className="inline">
                    vedere come cambierebbero le scadenze con un altro scenario, senza salvare
                    nulla.
                  </dd>
                </div>
              </dl>
            </details>
          </div>
        ) : null}

        {view.options.length === 0 ? (
          <EmptyState
            title={
              isDate ? "Nessuna data: aggiungi la prima" : "Nessuna opzione: aggiungi la prima"
            }
            description={
              isDate
                ? "Hai più opzioni? Aggiungile pure: una data fissa o un periodo."
                : "Una frase per ricordarti cosa hai in mente basta già."
            }
            action={
              open ? (
                <Button type="button" onClick={() => setForm({ mode: "add" })}>
                  <Plus aria-hidden className="size-4" />
                  {addLabel}
                </Button>
              ) : null
            }
          />
        ) : null}

        {wide ? null : compareBar}

        {showCompare && comparing.length === 2 ? (
          <CompareOptions
            a={comparing[0]!}
            b={comparing[1]!}
            type={view.type}
            reference={view.reference}
            context={view.locationCosts?.context ?? null}
            onClose={() => setShowCompare(false)}
          />
        ) : null}

        {wide ? null : costCompare}

        {active.length > 0 ? renderOptions(active, false) : null}

        {wide ? costCompare : null}

        {discarded.length > 0 ? (
          <details data-testid="discarded">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">
              Opzioni scartate ({discarded.length})
            </summary>
            <div className="pt-2">{renderOptions(discarded, true)}</div>
          </details>
        ) : null}
      </div>

      <HistoryList
        className={cn(
          frame &&
            "lg:col-span-full xl:col-span-1 xl:col-start-1 xl:row-start-3 min-[105rem]:col-start-3 min-[105rem]:row-start-2",
        )}
        events={view.events}
        draft={frame?.draft(view.key)}
        onDraft={frame ? (text) => frame.setDraft(view.key, text) : undefined}
        onAddNote={(note) =>
          ask(
            `la nota sulla ${subject}`,
            () => addNoteAction({ decisionId: view.id, note }),
            watching,
          )
        }
        sending={frame?.sending(view.key)}
        onSending={frame ? (on) => frame.setSending(view.key, on) : undefined}
      />

      {form ? (
        <OptionFormSheet
          key={form.mode === "edit" ? form.option.id : "new"}
          open
          onOpenChange={(next) => {
            if (!next) setForm(null);
          }}
          decision={{ id: view.id, type: view.type, status: view.status }}
          option={form.mode === "edit" ? form.option : null}
          locationChoices={view.locationChoices}
          partnerName={view.partnerName}
          meName={view.meName}
          estimateWriterName={view.locationCosts?.estimateWriterName ?? null}
          costContext={view.locationCosts?.context ?? null}
          api={formApi}
          onSaved={(message) => toast(message)}
          onStale={refresh}
        />
      ) : null}

      {chooseFor ? (
        <ChooseSheet
          key={chooseFor.id}
          open
          onOpenChange={(next) => {
            if (!next) setChooseFor(null);
          }}
          option={chooseFor}
          type={view.type}
          onConfirm={(exactDate) => choose(chooseFor, exactDate)}
        />
      ) : null}

      {referenceFor ? (
        <ReferenceSheet
          key={referenceFor.id}
          open
          onOpenChange={(next) => {
            if (!next) setReferenceFor(null);
          }}
          option={referenceFor}
          changedCount={view.changedCounts[referenceFor.id] ?? 0}
          onConfirm={() => setReference(referenceFor)}
        />
      ) : null}

      {reopening ? (
        <ReopenSheet
          open
          type={view.type}
          budgetItemStays={
            view.locationCosts?.links.some((l) => l.locationOptionId === view.chosenOptionId) ??
            false
          }
          onOpenChange={(next) => {
            if (!next) setReopening(false);
          }}
          onConfirm={reopen}
        />
      ) : null}
    </div>
  );
}
