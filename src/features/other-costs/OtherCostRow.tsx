"use client";

import { useEffect, useRef } from "react";
import { costRowText, OPTIONAL_TEXT, type CostRow } from "@/domain/other-costs";

/** The calculation without the name (the name is the button above it). */
function calcText(row: CostRow): string {
  const text = costRowText(row);
  const prefix = `${row.cost.name} · `;
  const calc = text.startsWith(prefix) ? text.slice(prefix.length) : text;
  // "Solo se lo vuoi" is always in the text, also when the figure is not available.
  return row.cost.included || /solo se lo vuoi/i.test(calc) ? calc : `${OPTIONAL_TEXT} · ${calc}`;
}

/**
 * One cost (AC4): the name opens the sheet; under it the calculation in text, with "solo se lo
 * vuoi" for the optional ones. `id="cost-{id}"`: opening the page with that hash puts the focus on
 * the name (links from the Budget).
 */
export function OtherCostRow({
  row,
  onOpen,
}: {
  row: CostRow;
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
    </li>
  );
}
