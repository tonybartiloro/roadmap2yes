import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { ProgrammeSummary } from "./types";

export const PROGRAMME_HREF = "/invitati/programma";
const EMPTY_LINE = "Gli orari e i luoghi, per chi ha detto sì.";

function entryTexts({ count, visible, canWrite }: NonNullable<ProgrammeSummary>) {
  const empty = count === 0 || count === null;
  const line = empty
    ? EMPTY_LINE
    : `${count === 1 ? "1 momento" : `${count} momenti`} · ${
        visible ? "lo vede chi ha detto sì." : "gli invitati non lo vedono ancora."
      }`;
  // a failed read: nobody knows what is there, "Apri" is true in every case
  if (count === null) return { line, button: "Apri il programma" };
  if (!canWrite) return { line, button: "Guarda il programma" };
  return { line, button: empty ? "Scrivi il programma" : "Apri il programma" };
}

/** The way in from the Inviti tab, right after the save the date and in the same box (design.md, "Dove sta"). */
export function ProgrammeEntry({ summary }: { summary: NonNullable<ProgrammeSummary> }) {
  const { line, button } = entryTexts(summary);
  return (
    <section
      aria-labelledby="inv-programma-title"
      className="bg-card shadow-card flex min-w-0 flex-col gap-3 rounded-xl p-4 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4 md:px-6"
      data-testid="programme-entry"
    >
      <div className="min-w-0 md:flex-1 md:basis-64">
        <h2 id="inv-programma-title" className="text-base font-semibold">
          Programma della giornata
        </h2>
        <p className="text-muted-foreground text-sm leading-5">{line}</p>
      </div>
      <Button asChild variant="outline" className="w-full md:w-auto">
        <Link href={PROGRAMME_HREF}>{button}</Link>
      </Button>
    </section>
  );
}
