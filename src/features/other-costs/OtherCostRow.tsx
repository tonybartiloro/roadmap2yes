"use client";

import { useEffect, useRef, useState } from "react";
import {
  canBringCost,
  costLinkNote,
  costLinkState,
  costRowText,
  COST_BRING_BLOCK_TEXT,
  OPTIONAL_TEXT,
  operatorsRowText,
  type CostRow,
} from "@/domain/other-costs";
import { agreedChange } from "@/domain/location-costs";
import { AgreedChangedNotice } from "@/features/location-costs/AgreedChangedNotice";
import { BringDialog } from "@/features/location-costs/BudgetLinkDialog";
import { BringControl, supplierOffer } from "@/features/location-costs/BudgetLinkControl";
import type { LiveCategory } from "@/features/location-costs/types";
import type { SupplierLinks } from "@/features/suppliers/types";
import { formatEuroBig } from "@/lib/money";
import { bringCostToBudgetAction, categoryItemsAction } from "./actions";
import { CostChangedHint } from "./CostChangedHint";
import type { CostBudgetLink } from "./types";

/** What a row needs to offer the link to the Budget (absent = no link UI, as in step A). */
export interface CostLinkEnv {
  /** The live Budget item of this cost, if any. */
  link: CostBudgetLink | null;
  /** `costLinkReady`: the Budget has the link column. */
  ready: boolean;
  categories: readonly LiveCategory[];
  /** "per 90 persone": adults and children counted by a cost, `null` without people. */
  peopleText: string | null;
  partnerName: string;
  suppliers?: SupplierLinks | null;
}

/** The calculation without the name (the name is the button above it). */
function calcText(row: CostRow): string {
  // Nobody to count: no figure at all, never "€ 0" (D8).
  const text =
    row.state === "no_people"
      ? `${row.cost.name} · a persona · ${COST_BRING_BLOCK_TEXT.no_people}`
      : costRowText(row);
  const prefix = `${row.cost.name} · `;
  const calc = text.startsWith(prefix) ? text.slice(prefix.length) : text;
  // "Solo se lo vuoi" is always in the text, also when the figure is not available.
  return row.cost.included || /solo se lo vuoi/i.test(calc) ? calc : `${OPTIONAL_TEXT} · ${calc}`;
}

/** Refusals after which the cost or the Budget moved: the page is refreshed to show the truth. */
const REFRESH_CODES = [
  "amount_changed",
  "category_deleted",
  "cost_not_countable",
  "not_counted",
  "no_people",
  "unavailable",
  "too_large",
  "no_schema",
];

/** The link to the Budget under a cost (AC11, AC12): bring, see, or follow the amount. */
function CostLinkControl({ row, env }: { row: CostRow; env: CostLinkEnv }) {
  const { cost } = row;
  const { link } = env;
  const cents = row.state === "complete" && row.line ? row.line.cents : null;
  const state = costLinkState(link, { included: cost.included, deletedAt: null }, cents);
  // The dialog keeps the last figure it showed when the cost stops counting meanwhile, so the
  // refusal is read in it (QA-3); a new figure replaces it (REV-12).
  const [last, setLast] = useState(cents);
  if (cents !== null && cents !== last) setLast(cents);
  const shown = cents ?? last;
  const allowed = canBringCost(cost, { state: row.state, line: row.line }, env.ready);
  const note = costLinkNote(state);
  const agreed =
    state === "linked" && cost.kind === "per_person" && cents !== null
      ? agreedChange(link, cents)
      : null;
  const offer = supplierOffer(env.suppliers, { otherCostId: cost.id });
  // Only a counted cost is offered; a supplier already there stays reachable.
  const supplier = cost.included || offer?.label === "Vedi il fornitore" ? offer : null;
  return (
    <BringControl
      textLink
      supplier={supplier}
      link={link ? { categoryId: link.categoryId, plannedCents: link.plannedCents } : null}
      // Optional costs only say why there is no button (AC11).
      buttonless={!link && !cost.included}
      keepOpen
      allowed={
        allowed.ok ? { ok: true } : { ok: false, text: COST_BRING_BLOCK_TEXT[allowed.reason] }
      }
      dialog={(slot) =>
        shown === null ? null : (
          <BringDialog
            open
            onOpenChange={slot.onOpenChange}
            returnFocus={slot.returnFocus}
            description={cost.name}
            amountText={`Previsto ${formatEuroBig(shown)}${
              cost.kind === "per_person" && env.peopleText ? ` · ${env.peopleText}` : ""
            }`}
            plannedCents={Number(shown)}
            categories={env.categories}
            seedsCategories={false}
            // A deleted category is not preselected (P8): the user picks a live one.
            initialCategoryId={
              env.categories.some((c) => c.id === cost.categoryId) ? cost.categoryId : ""
            }
            // The amount on screen goes along: the server refuses if it changed (BR4).
            bring={(categoryId) =>
              bringCostToBudgetAction({
                costId: cost.id,
                categoryId,
                expectedCents: Number(shown),
              })
            }
            refreshCodes={REFRESH_CODES}
            loadItems={async (categoryId) => {
              const result = await categoryItemsAction({ categoryId });
              return result.ok ? result.data.items : null;
            }}
            partnerName={env.partnerName}
            onBrought={slot.onBrought}
          />
        )
      }
    >
      {note ? <p className="text-muted-foreground text-sm">{note}</p> : null}
      {link && state === "stale" && cents !== null ? (
        <CostChangedHint item={link} cents={cents} partnerName={env.partnerName} />
      ) : null}
      {link && agreed ? (
        <AgreedChangedNotice item={link} change={agreed} partnerName={env.partnerName} />
      ) : null}
    </BringControl>
  );
}

/**
 * One cost (AC4): the name opens the sheet; under it the calculation in text, with "solo se lo
 * vuoi" for the optional ones. `id="cost-{id}"`: opening the page with that hash puts the focus on
 * the name (links from the Budget).
 */
export function OtherCostRow({
  row,
  onOpen,
  linkEnv,
  operatorRoles,
}: {
  row: CostRow;
  linkEnv?: CostLinkEnv;
  /** The live roles of this cost's operators; absent = nothing about operators (schema not ready). */
  operatorRoles?: readonly string[];
  onOpen: (cost: CostRow["cost"], opener: HTMLButtonElement) => void;
}) {
  const { cost } = row;
  const anchor = `cost-${cost.id}`;
  const nameRef = useRef<HTMLButtonElement>(null);
  const operatorsLine = operatorRoles ? operatorsRowText(operatorRoles, cost.included) : null;

  useEffect(() => {
    const focusIfTarget = () => {
      if (window.location.hash !== `#${anchor}`) return;
      nameRef.current?.scrollIntoView({ block: "center" });
      nameRef.current?.focus();
    };
    focusIfTarget();
    window.addEventListener("hashchange", focusIfTarget);
    return () => window.removeEventListener("hashchange", focusIfTarget);
  }, [anchor]);

  return (
    <li
      id={anchor}
      data-testid={`cost-${cost.id}`}
      className="border-border flex min-w-0 scroll-mt-20 flex-col gap-2 border-t px-4 py-4 break-words lg:px-5 @lg:flex-row @lg:items-center @lg:justify-between @lg:gap-4"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <button
          ref={nameRef}
          type="button"
          className="focus-visible:ring-ring -my-2.5 inline-flex min-h-11 max-w-full items-center self-start text-left font-semibold [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
          onClick={(event) => onOpen(cost, event.currentTarget)}
        >
          {cost.name}
        </button>
        <p className="text-muted-foreground text-sm tabular-nums">{calcText(row)}</p>
        {operatorsLine ? (
          <p className="text-muted-foreground text-sm break-words">{operatorsLine}</p>
        ) : null}
      </div>
      {linkEnv ? (
        // beside the name when there is room: on the right edge of the card
        <div className="min-w-0 empty:hidden @lg:max-w-72 @lg:shrink-0 @lg:text-right @2xl:max-w-96 @lg:[&>[data-testid=budget-link]]:items-end">
          <CostLinkControl row={row} env={linkEnv} />
        </div>
      ) : null}
    </li>
  );
}
