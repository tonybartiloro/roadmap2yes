import Link from "next/link";
import { rolesShownText, SUPPLIERS_SHOWN } from "@/domain/other-costs";
import type { OperatorsSummaryData } from "./types";

/**
 * The read-only operators of Scelte → Location (AC5, DES-P9), shown beneath "per 92 persone · 5
 * operatori" (the count is there, `PeopleChange`): with `budget/read` the roles by supplier (first 3
 * roles each, first 5 suppliers, like the cost row) and the link to change them. Nothing with 0
 * counted operators or without `budget/read` (the number alone is already on the people line).
 */
export function OperatorsSummary({ summary }: { summary: OperatorsSummaryData }) {
  const { bySupplier } = summary;
  if (summary.count <= 0 || bySupplier === null || bySupplier.length === 0) return null;
  const shown = bySupplier.slice(0, SUPPLIERS_SHOWN);
  const more = bySupplier.length - shown.length;
  return (
    <section
      aria-label="Operatori contati"
      className="flex flex-col gap-1 break-words"
      data-testid="operators-summary"
    >
      <ul className="flex flex-col gap-1">
        {shown.map((s) => (
          <li key={s.supplierId}>
            <span className="font-semibold">{s.name}</span>: {rolesShownText(s.roles)}
          </li>
        ))}
        {more > 0 ? (
          <li className="text-muted-foreground">
            e altri {more} {more === 1 ? "fornitore" : "fornitori"}
          </li>
        ) : null}
      </ul>
      <Link
        href="/budget/costi"
        className="text-primary inline-flex min-h-11 items-center self-start underline underline-offset-4"
      >
        Modifica nei Costi stimati
      </Link>
    </section>
  );
}
