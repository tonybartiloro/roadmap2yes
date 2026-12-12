import Link from "next/link";
import { plural } from "@/components/format";
import type { OperatorsSummaryData } from "./types";

/**
 * The read-only operators of Scelte → Location (AC5, DES-P9): the counted number and, with
 * `budget/read`, the roles by supplier and the link to change them. Hidden with 0 counted
 * operators; the operators themselves are edited in "Costi stimati", never here.
 */
export function OperatorsSummary({ summary }: { summary: OperatorsSummaryData }) {
  if (summary.count <= 0) return null;
  const { bySupplier } = summary;
  return (
    <section
      aria-labelledby="operators-summary-title"
      className="border-border flex flex-col gap-2 rounded-lg border p-4 break-words"
      data-testid="operators-summary"
    >
      <h2 id="operators-summary-title" className="text-base font-semibold">
        Operatori
      </h2>
      <p>{plural(summary.count, "operatore contato", "operatori contati")} nei totali</p>
      {bySupplier !== null ? (
        <>
          <ul className="flex flex-col gap-1">
            {bySupplier.map((s) => (
              <li key={s.supplierId}>
                <span className="font-semibold">{s.name}</span>: {s.roles.join(", ")}
              </li>
            ))}
          </ul>
          <Link
            href="/budget/costi"
            className="text-primary inline-flex min-h-11 items-center self-start underline underline-offset-4"
          >
            Modifica nei Costi stimati
          </Link>
        </>
      ) : null}
    </section>
  );
}
