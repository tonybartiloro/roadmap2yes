"use client";

import { useEffect, useRef } from "react";
import {
  canBringCost,
  costLinkNote,
  costLinkState,
  costRowText,
  COST_BRING_BLOCK_TEXT,
  OPTIONAL_TEXT,
  type CostRow,
} from "@/domain/other-costs";
import { BringDialog } from "@/features/location-costs/BudgetLinkDialog";
import { BringControl } from "@/features/location-costs/BudgetLinkControl";
import type { LiveCategory } from "@/features/location-costs/types";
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
  /** "per 92 persone", `null` without people. */
  peopleText: string | null;
  partnerName: string;
}

/** The calculation without the name (the name is the button above it). */
function calcText(row: CostRow): string {
  const text = costRowText(row);
  const prefix = `${row.cost.name} · `;
  const calc = text.startsWith(prefix) ? text.slice(prefix.length) : text;
  // "Solo se lo vuoi" is always in the text, also when the figure is not available.
  return row.cost.included || /solo se lo vuoi/i.test(calc) ? calc : `${OPTIONAL_TEXT} · ${calc}`;
}

/** The link to the Budget under a cost (AC11, AC12): bring, see, or follow the amount. */
function CostLinkControl({ row, env }: { row: CostRow; env: CostLinkEnv }) {
  const { cost } = row;
  const { link } = env;
  const cents = row.state === "complete" && row.line ? row.line.cents : null;
  const state = costLinkState(link, { included: cost.included, deletedAt: null }, cents);

  if (!link && !cost.included) {
    // Optional costs only say why there is no button (AC11).
    return <p className="text-muted-foreground text-sm">{COST_BRING_BLOCK_TEXT.not_counted}</p>;
  }
  const allowed = canBringCost(cost, { state: row.state, line: row.line }, env.ready);
  const note = costLinkNote(state);
  return (
    <BringControl
      link={link ? { categoryId: link.categoryId, plannedCents: link.plannedCents } : null}
      allowed={
        allowed.ok ? { ok: true } : { ok: false, text: COST_BRING_BLOCK_TEXT[allowed.reason] }
      }
      dialog={(slot) =>
        cents === null ? null : (
          <BringDialog
            open
            onOpenChange={slot.onOpenChange}
            returnFocus={slot.returnFocus}
            description={cost.name}
            amountText={`Previsto ${formatEuroBig(cents)}${
              cost.kind === "per_person" && env.peopleText ? ` · ${env.peopleText}` : ""
            }`}
            plannedCents={Number(cents)}
            categories={env.categories}
            // A deleted category is not preselected (P8): the user picks a live one.
            initialCategoryId={
              env.categories.some((c) => c.id === cost.categoryId) ? cost.categoryId : ""
            }
            bring={(categoryId) => bringCostToBudgetAction({ costId: cost.id, categoryId })}
            refreshCodes={["category_deleted", "cost_not_countable"]}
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
}: {
  row: CostRow;
  linkEnv?: CostLinkEnv;
  onOpen: (cost: CostRow["cost"], opener: HTMLButtonElement) => void;
}) {
  const { cost } = row;
  const anchor = `cost-${cost.id}`;
  const nameRef = useRef<HTMLButtonElement>(null);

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
      className="border-border bg-card flex min-w-0 scroll-mt-20 flex-col gap-1 rounded-lg border p-3 break-words"
    >
      <button
        ref={nameRef}
        type="button"
        className="text-primary focus-visible:ring-ring inline-flex min-h-11 items-center self-start text-left font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
        onClick={(event) => onOpen(cost, event.currentTarget)}
      >
        {cost.name}
      </button>
      <p className="text-sm tabular-nums">{calcText(row)}</p>
      {linkEnv ? <CostLinkControl row={row} env={linkEnv} /> : null}
    </li>
  );
}
