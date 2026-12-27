import { ListChecks, Phone, Users } from "lucide-react";
import { plural } from "@/components/format";
import { NoticeRow } from "@/components/NoticeRow";
import { Button } from "@/components/ui/button";
import { contacts, copyIsOver, seating } from "@/domain/day";
import type { DayData } from "../page/data";
import { DeviceCopyCard } from "./DeviceCopyCard";

const UNREAD = "Non è stato possibile controllare";

function programmeRow(part: DayData["moments"]): string {
  if (part.status !== "ok") return UNREAD;
  return part.data.length === 0
    ? "Nessun momento nel programma"
    : `${plural(part.data.length, "momento", "momenti")} nel programma`;
}

function suppliersRow(part: DayData["suppliers"]): string {
  if (part.status !== "ok") return UNREAD;
  if (part.data.length === 0) return "Nessun fornitore";
  const missing = contacts(part.data).missing.length;
  return missing === 0
    ? "Tutti i fornitori hanno il numero"
    : `${plural(missing, "fornitore", "fornitori")} senza numero`;
}

function seatsRow(part: DayData["guests"]): string {
  if (part.status !== "ok") return UNREAD;
  const seats = seating(part.data.tables, part.data.people);
  const left = seats.unplaced.length;
  if (left > 0) return `${plural(left, "persona", "persone")} senza tavolo`;
  return seats.tables.length === 0 ? "Nessun invitato a tavola" : "Tutti hanno un tavolo";
}

/** "Il giorno del matrimonio" in Opzioni: is it ready, the copy of this phone, the page itself. */
export function PrepareScreen({ data, now }: { data: DayData; now: Date }) {
  return (
    <>
      <section aria-labelledby="pronti" className="flex flex-col gap-2">
        <h2 id="pronti" className="text-section">
          Pronti?
        </h2>
        {data.moments.status === "hidden" ? null : (
          <NoticeRow
            icon={<ListChecks />}
            title={programmeRow(data.moments)}
            href="/invitati/programma"
          />
        )}
        {data.suppliers.status === "hidden" ? null : (
          <NoticeRow
            icon={<Phone />}
            title={suppliersRow(data.suppliers)}
            href="/budget/fornitori"
          />
        )}
        {data.guests.status === "hidden" ? null : (
          <NoticeRow icon={<Users />} title={seatsRow(data.guests)} href="/invitati?vista=tavoli" />
        )}
      </section>
      <DeviceCopyCard over={data.dateState === "chosen" && copyIsOver(data.date, now)} />
      <section className="bg-card shadow-card flex flex-col gap-3 rounded-lg p-4 lg:rounded-xl lg:p-5">
        {/* a whole page load, so that the service worker sees it */}
        <Button asChild className="w-full sm:w-fit">
          <a href="/giorno">Apri la pagina del giorno</a>
        </Button>
        <p className="text-muted-foreground text-sm">
          Provatela adesso: accesa la copia, mettete la modalità aereo e riaprite l&apos;app.
        </p>
      </section>
    </>
  );
}
