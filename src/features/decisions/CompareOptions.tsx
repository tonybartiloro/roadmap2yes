"use client";

import { useId } from "react";
import { MoveRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { incompleteText, withExtrasText } from "@/domain/location-costs";
import { computeFor } from "@/features/location-costs/EstimateSummary";
import type { EstimateContext } from "@/features/location-costs/types";
import { formatEuroBig } from "@/lib/money";
import { comparisonRows, type CompareCell } from "./model";
import { ProConList, SafeLink } from "./OptionCard";
import type { OptionView, ReferenceView } from "./types";

/** Sticky label column with a visible right edge while the table scrolls (none from 768 px). */
const STICKY =
  "bg-surface sticky left-0 z-10 shadow-[4px_0_6px_-4px_var(--foreground)] md:shadow-none";

/** The total as plain text: amount and "con gli extra" on two lines, or the reason there is none. */
function totalCell(option: OptionView, context: EstimateContext): CompareCell {
  const { estimate } = computeFor(
    option.pricePerPerson,
    option.costItems,
    context,
    option.partyPricePerPerson,
    option.operatorPriceCents ?? null,
  );
  switch (estimate.state) {
    case "empty":
      return { kind: "empty" };
    case "unavailable":
      return { kind: "text", text: "Numero non disponibile" };
    case "incomplete":
      return { kind: "text", text: incompleteText(estimate.missing, estimate.missingOperators) };
    default:
      return {
        kind: "text",
        text: [formatEuroBig(estimate.total), withExtrasText(estimate)].filter(Boolean).join("\n"),
      };
  }
}

function Cell({ cell }: { cell: CompareCell }) {
  switch (cell.kind) {
    case "empty":
      return <span aria-label="nessun dato">—</span>;
    case "text":
      return <span className="break-words whitespace-pre-line">{cell.text}</span>;
    case "link":
      return <SafeLink href={cell.href} />;
    case "list":
      if (cell.tone === "plain") {
        return (
          <ul className="flex flex-col gap-1">
            {cell.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        );
      }
      return <ProConList items={cell.items} tone={cell.tone} />;
  }
}

/**
 * "Confronta 2" (AC17): one table, same rows for both options. On a phone the label column stays
 * fixed (sticky) while the table scrolls sideways; from 768 px the two columns sit side by side.
 */
export function CompareOptions({
  a,
  b,
  type,
  reference,
  context = null,
  onClose,
}: {
  a: OptionView;
  b: OptionView;
  type: string;
  reference: ReferenceView | null;
  /** Location only: adds the "Totale stimato" row (AC9). */
  context?: EstimateContext | null;
  onClose: () => void;
}) {
  const headingId = useId();
  // The "Prezzo party" row exists only with the party columns (the default of the model is "on").
  const rows = comparisonRows(
    a,
    b,
    type,
    reference,
    context?.partyReady === true,
    context?.operatorsReady === true,
  );
  if (context) {
    const at = rows.findIndex((r) => r.label === "Altri costi");
    const cell = (o: OptionView): CompareCell => totalCell(o, context);
    rows.splice(at < 0 ? rows.length : at + 1, 0, {
      label: "Totale stimato",
      cells: [cell(a), cell(b)],
    });
  }
  return (
    <section aria-labelledby={headingId} data-testid="compare" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-section">
          Confronto
        </h2>
        <Button type="button" variant="outline" onClick={onClose}>
          <X aria-hidden className="size-4" />
          Chiudi il confronto
        </Button>
      </div>
      {/* Visible and read out: on a phone the second option is off to the right (DES-33). */}
      <p
        data-testid="compare-hint"
        className="text-muted-foreground flex items-center gap-1.5 text-sm md:hidden"
      >
        <MoveRight aria-hidden className="size-4 shrink-0" />
        Scorri di lato per vedere l&apos;altra opzione.
      </p>
      <div
        role="region"
        aria-labelledby={headingId}
        tabIndex={0}
        className="bg-surface shadow-card focus-visible:ring-ring relative max-w-full overflow-x-auto rounded-lg focus-visible:ring-2 focus-visible:outline-none lg:rounded-xl"
      >
        {/* Fixed narrow columns on a phone so a slice of the next option peeks in; the sticky
            label column has a side shadow as its edge. From 768 px: two equal columns. */}
        <table className="w-[calc(7rem+19rem)] table-fixed border-collapse text-left text-base md:w-full">
          <caption className="sr-only">
            Confronto tra {a.title} e {b.title}. Su schermi stretti scorri in orizzontale.
          </caption>
          <thead>
            <tr>
              <th scope="col" className={`${STICKY} w-28 p-3 md:w-32`}>
                <span className="sr-only">Voce</span>
              </th>
              {[a, b].map((option) => (
                <th
                  key={option.id}
                  scope="col"
                  className="w-[9.5rem] p-3 align-top text-[18px] leading-6 break-words md:w-1/2"
                >
                  {option.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-border border-t align-top">
                <th
                  scope="row"
                  className={`${STICKY} text-muted-foreground w-28 p-3 font-normal md:w-32`}
                >
                  {row.label}
                </th>
                {row.cells.map((cell, index) => (
                  <td key={index} className="p-3">
                    <Cell cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
