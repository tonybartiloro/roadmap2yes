"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { HelpLink } from "@/components/HelpLink";
import { Button } from "@/components/ui/button";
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
import { formatEuroBig } from "@/lib/money";
import { CandidateTotals } from "./CandidateTotals";
import { GrandTotal } from "./GrandTotal";
import { OtherCostRow } from "./OtherCostRow";
import { OtherCostSheet, type CostWithVersion } from "./OtherCostSheet";
import { locationInput } from "./reads";
import type { CostsSnapshot } from "./types";

/** The live-cost limit of the database guard (`too_many_costs`). */
export const MAX_COSTS = 100;
const NONE = "none";

interface SheetState {
  cost: CostWithVersion | null;
  open: boolean;
  /** Remounts the sheet so its fields start from the right values. */
  n: number;
}

const groupDomId = (key: string | null): string => `cost-group-${key ?? NONE}`;

/**
 * `/budget/costi` (AC2-AC10): the fixed order is total, people, locations (when none is chosen),
 * then the costs by category with "Senza categoria" last. The commands are always visible: for a
 * read-only user the database refuses and the sheet shows the message.
 */
export function OtherCostsPage({
  snapshot,
  partnerName,
  writerName,
  canWrite = true,
}: {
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

  return (
    <div className="flex min-w-0 flex-col gap-6" data-testid="other-costs-page">
      <div className="flex flex-col gap-1">
        <Link
          href="/budget"
          className="text-primary inline-flex min-h-11 items-center self-start underline underline-offset-4"
        >
          ← Budget
        </Link>
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl leading-8 font-semibold">Costi stimati</h1>
          <HelpLink route="/budget" />
        </div>
        <p className="text-muted-foreground">
          Quanto spendi oltre la location e in tutto. Il Budget cambia solo se lo porti tu.
        </p>
      </div>

      <GrandTotal
        gt={gt}
        location={location}
        optionalOnly={others.hasOptional && !others.optionalUnavailable ? others.optional : null}
      />

      {context && resolved ? (
        <PeopleChange
          context={context}
          resolved={resolved}
          showSource
          partnerName={partnerName}
          writerName={writerName}
          {...(noOne ? { text: NO_PEOPLE_MESSAGE } : {})}
        />
      ) : null}

      {context && location.kind === "none" ? <CandidateTotals candidates={candidates} /> : null}

      <section aria-labelledby={`${uid}-costs`} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={`${uid}-costs`} className="text-xl leading-7 font-semibold">
            Costi
          </h2>
          <Button
            ref={addRef}
            type="button"
            variant="outline"
            className="min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            aria-disabled={atLimit || undefined}
            aria-describedby={atLimit ? `${uid}-limit` : undefined}
            onClick={(event) => openSheet(null, event.currentTarget)}
          >
            <Plus aria-hidden className="size-4" />
            Aggiungi un costo
          </Button>
        </div>
        {atLimit ? (
          <p id={`${uid}-limit`} className="text-muted-foreground text-sm">
            Hai raggiunto i 100 costi.
          </p>
        ) : null}

        {costs.length === 0 ? (
          <p className="text-muted-foreground">
            Qui scrivi i costi come te li danno i fornitori: fotografo, musica, fiori, abiti.
            Contali nel totale o tienili come facoltativi.
          </p>
        ) : (
          others.groups.map((group) => (
            <section
              key={group.categoryId ?? NONE}
              aria-labelledby={groupDomId(group.categoryId)}
              className="flex flex-col gap-2"
            >
              <h3
                id={groupDomId(group.categoryId)}
                tabIndex={-1}
                className="text-base font-semibold break-words tabular-nums focus-visible:outline-none"
              >
                {nameOf(group.categoryId)}
                {group.unavailable
                  ? ` · ${NUMBER_UNAVAILABLE_TEXT}`
                  : group.rows.some((r) => r.counted && r.state === "no_people")
                    ? ` · ${COST_BRING_BLOCK_TEXT.no_people}`
                    : group.rows.some((r) => r.counted)
                      ? ` · ${formatEuroBig(group.subtotal)}`
                      : ""}
              </h3>
              <ul className="flex flex-col gap-2">
                {group.rows.map((row) => (
                  <OtherCostRow
                    key={row.cost.id}
                    row={row}
                    onOpen={(cost, from) => openSheet(cost, from)}
                    {...(operatorsReady
                      ? { operatorRoles: (byCost.get(row.cost.id) ?? []).map((o) => o.role) }
                      : {})}
                    linkEnv={{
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
