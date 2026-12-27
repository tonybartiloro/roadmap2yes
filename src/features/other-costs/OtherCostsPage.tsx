"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { TRAILS } from "@/components/trails";
import { forPeopleText, NO_PEOPLE_MESSAGE, resolvePeople } from "@/domain/location-costs";
import {
  grandTotal,
  limitCount,
  operatorsByCost,
  otherCostsTotal,
  perCandidate,
  COST_BRING_BLOCK_TEXT,
  NUMBER_UNAVAILABLE_TEXT,
  type Candidate,
  type OtherCost,
} from "@/domain/other-costs";
import { computeEstimate } from "@/features/location-costs/reads";
import { PeopleChange } from "@/features/location-costs/EstimateSummary";
import type { SupplierLinks } from "@/features/suppliers/types";
import { formatEuroBig } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CandidateTotals } from "./CandidateTotals";
import { GrandTotal } from "./GrandTotal";
import { OtherCostRow } from "./OtherCostRow";
import { OtherCostSheet, type CostWithVersion } from "./OtherCostSheet";
import { locationInput } from "./reads";
import type { CostsSnapshot } from "./types";

/** The live-cost limit of the database guard (`too_many_costs`). */
export const MAX_COSTS = 100;
const NONE = "none";
const CARD = "bg-card shadow-card rounded-lg lg:rounded-xl";

interface SheetState {
  cost: CostWithVersion | null;
  open: boolean;
  /** Remounts the sheet so its fields start from the right values. */
  n: number;
}

const groupDomId = (key: string | null): string => `cost-group-${key ?? NONE}`;

/**
 * `/budget/costi` (AC2-AC10): the fixed order is total, people, locations (when none is chosen),
 * then the costs by category with "Senza categoria" last; from 1024 px the first three are a column
 * beside the costs. The commands are always visible: for a
 * read-only user the database refuses and the sheet shows the message.
 */
export function OtherCostsPage({
  snapshot,
  partnerName,
  writerName,
  canWrite = true,
  supplierLinks = null,
}: {
  /** For the link to Fornitori; `null` = nothing is shown. */
  supplierLinks?: SupplierLinks | null;
  snapshot: CostsSnapshot;
  /** `false` = only `budget/read`: the operators show as text, with no buttons. */
  canWrite?: boolean;
  partnerName: string;
  /** Who changed the number of people last ("Cambiato da {nome}"), when known. */
  writerName: string | null;
}) {
  const router = useRouter();
  const uid = useId();
  const { costs, categories, headcount, context } = snapshot;
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const deleted = useRef<{ id: string; keys: (string | null)[]; own: string | null } | null>(null);
  const skipCloseFocus = useRef(false);
  // The refreshed list can arrive before or after `onDeleted`: the effect runs on both.
  const [deletedTick, setDeletedTick] = useState(0);

  const others = useMemo(
    () =>
      otherCostsTotal(
        costs,
        categories.map((c) => c.id),
        headcount,
      ),
    [costs, categories, headcount],
  );
  const location = locationInput(snapshot);
  const gt = grandTotal(location, others);
  const resolved = context ? resolvePeople(context.setting, context.counts, context.band) : null;
  const noOne =
    headcount !== null && headcount.main.adults + headcount.main.children === 0 && costs.length > 0;

  const candidates = useMemo(() => {
    if (!context || location.kind !== "none") return [];
    const list: Candidate[] = snapshot.locations
      .filter((l) => l.deletedAt === null && l.status === "candidate")
      .map((l) => ({
        id: l.id,
        name: l.title,
        estimate: computeEstimate(
          l.prices,
          l.costItems,
          context,
          l.partyPrices,
          l.operatorPriceCents ?? null,
        ),
        discarded: false,
        deleted: false,
      }));
    return perCandidate(list, others);
  }, [snapshot.locations, context, location.kind, others]);

  // After a delete: the title of the next group (or its own, if it still has costs), else the add button.
  useEffect(() => {
    const gone = deleted.current;
    if (!gone || costs.some((c) => c.id === gone.id)) return;
    deleted.current = null;
    const present = new Set(others.groups.map((g) => g.categoryId));
    const from = gone.keys.indexOf(gone.own);
    const next = [gone.own, ...gone.keys.slice(from + 1)].find((k) => present.has(k));
    const target = next === undefined ? addRef.current : document.getElementById(groupDomId(next));
    target?.focus();
  }, [costs, others.groups, deletedTick]);

  const atLimit = costs.length >= MAX_COSTS;
  const openSheet = (cost: OtherCost | null, from: HTMLElement | null) => {
    if (cost === null && atLimit) return;
    opener.current = from;
    setSheet((s) => ({
      cost: costs.find((c) => c.id === cost?.id) ?? null,
      open: true,
      n: (s?.n ?? 0) + 1,
    }));
  };
  const operatorsReady = snapshot.operatorsReady === true;
  const allOperators = useMemo(() => snapshot.operators ?? [], [snapshot.operators]);
  const suppliers = useMemo(
    () => costs.map((c) => ({ id: c.id, name: c.name, included: c.included, deleted: false })),
    [costs],
  );
  const byCost = useMemo(() => operatorsByCost(suppliers, allOperators), [suppliers, allOperators]);
  const operatorsLimit = useMemo(
    () => limitCount(suppliers, allOperators),
    [suppliers, allOperators],
  );
  const linkOf = (costId: string) => snapshot.links.find((l) => l.otherCostId === costId) ?? null;
  const nameOf = (key: string | null) =>
    key === null
      ? "Senza categoria"
      : (categories.find((c) => c.id === key)?.name ?? "Senza categoria");

  const addButton = (
    <Button
      ref={addRef}
      type="button"
      size="icon"
      className="shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 md:w-auto md:px-[18px]"
      aria-label="Aggiungi un costo"
      aria-disabled={atLimit || undefined}
      aria-describedby={atLimit ? `${uid}-limit` : undefined}
      onClick={(event) => openSheet(null, event.currentTarget)}
    >
      <Plus aria-hidden className="size-6! md:size-5!" />
      <span className="hidden md:inline">Aggiungi un costo</span>
    </Button>
  );

  return (
    // the same edges as Soldi, at most 1200 wide (design §6)
    <div
      data-wide
      className="flex w-full min-w-0 flex-col gap-4 lg:max-w-[1200px]"
      data-testid="other-costs-page"
    >
      <div>
        <PageHeader
          title="Costi stimati"
          trail={TRAILS["/budget/costi"]}
          help="/budget"
          action={addButton}
          className="mb-1 md:mb-1"
        />
        <p className="text-muted-foreground">
          Quanto spendi oltre la location e in tutto. Il budget cambia solo se lo porti tu.
        </p>
      </div>

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <GrandTotal
            gt={gt}
            location={location}
            optionalOnly={
              others.hasOptional && !others.optionalUnavailable ? others.optional : null
            }
          />

          {context && resolved ? (
            <PeopleChange
              card
              context={context}
              resolved={resolved}
              showSource
              partnerName={partnerName}
              writerName={writerName}
              {...(noOne ? { text: NO_PEOPLE_MESSAGE } : {})}
            />
          ) : null}

          {context && location.kind === "none" ? <CandidateTotals candidates={candidates} /> : null}
        </div>

        <section
          aria-labelledby={`${uid}-costs`}
          className="@container flex min-w-0 flex-col gap-4"
        >
          <h2 id={`${uid}-costs`} className="sr-only">
            Costi
          </h2>
          {atLimit ? (
            <p id={`${uid}-limit`} className="text-muted-foreground text-sm">
              Hai raggiunto i 100 costi.
            </p>
          ) : null}

          {costs.length === 0 ? (
            <EmptyState
              title="Qui scrivi i costi come te li danno i fornitori"
              description="Fotografo, musica, fiori, abiti. Contali nel totale o tienili come facoltativi."
            />
          ) : (
            others.groups.map((group) => (
              <section
                key={group.categoryId ?? NONE}
                aria-labelledby={groupDomId(group.categoryId)}
                className={cn(CARD, "flex flex-col")}
              >
                <h3
                  id={groupDomId(group.categoryId)}
                  tabIndex={-1}
                  className="focus-visible:ring-ring flex flex-wrap items-baseline justify-between gap-x-3 rounded-t-lg px-4 py-4 text-base font-semibold break-words focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset lg:px-5"
                >
                  <span className="min-w-0">{nameOf(group.categoryId)}</span>
                  <span className="ml-auto lining-nums tabular-nums">
                    {group.unavailable
                      ? NUMBER_UNAVAILABLE_TEXT
                      : group.rows.some((r) => r.counted && r.state === "no_people")
                        ? COST_BRING_BLOCK_TEXT.no_people
                        : group.rows.some((r) => r.counted)
                          ? formatEuroBig(group.subtotal)
                          : ""}
                  </span>
                </h3>
                <ul className="flex flex-col">
                  {group.rows.map((row) => (
                    <OtherCostRow
                      key={row.cost.id}
                      row={row}
                      onOpen={(cost, from) => openSheet(cost, from)}
                      {...(operatorsReady
                        ? { operatorRoles: (byCost.get(row.cost.id) ?? []).map((o) => o.role) }
                        : {})}
                      linkEnv={{
                        suppliers: supplierLinks,
                        link: linkOf(row.cost.id),
                        ready: snapshot.costLinkReady,
                        categories,
                        // What a cost counts: adults and children of the main party, no infants.
                        peopleText: headcount
                          ? forPeopleText({ ...headcount.main, infants: 0 })
                          : null,
                        partnerName,
                      }}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </section>
      </div>

      {sheet ? (
        <OtherCostSheet
          key={sheet.n}
          open={sheet.open}
          onOpenChange={(open) => setSheet((s) => (s ? { ...s, open } : s))}
          cost={sheet.cost}
          categories={categories}
          headcount={headcount}
          partnerName={partnerName}
          operatorsReady={operatorsReady}
          operators={allOperators.filter((o) => !o.deleted && o.otherCostId === sheet.cost?.id)}
          operatorsLimit={operatorsLimit}
          canWrite={canWrite}
          linked={sheet.cost !== null && linkOf(sheet.cost.id) !== null}
          onStale={() => router.refresh()}
          onDeleted={(cost) => {
            const own = others.groups.find((g) => g.rows.some((r) => r.cost.id === cost.id));
            deleted.current = {
              id: cost.id,
              keys: others.groups.map((g) => g.categoryId),
              own: own?.categoryId ?? null,
            };
            skipCloseFocus.current = true;
            setDeletedTick((t) => t + 1);
          }}
          onCloseFocus={() => {
            if (skipCloseFocus.current) {
              skipCloseFocus.current = false;
              return;
            }
            const from = opener.current;
            (from?.isConnected ? from : addRef.current)?.focus();
          }}
        />
      ) : null}
    </div>
  );
}
