import Link from "next/link";
import { Button } from "@/components/ui/button";

export const PAGE_HREF = "/invitati/pagina";

/** The way into the wedding page from the Inviti tab, in the same box as the programme above it. */
export function PageEntry() {
  return (
    <section
      aria-labelledby="inv-pagina-title"
      className="bg-card shadow-card flex min-w-0 flex-col gap-3 rounded-xl p-4 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4 md:px-6"
      data-testid="page-entry"
    >
      <div className="min-w-0 md:flex-1 md:basis-64">
        <h2 id="inv-pagina-title" className="text-base font-semibold">
          La pagina del matrimonio
        </h2>
        <p className="text-muted-foreground text-sm leading-5">
          Quello che gli ospiti trovano nel loro link: luogo, storia e altro.
        </p>
      </div>
      <Button asChild variant="outline" className="w-full md:w-auto">
        <Link href={PAGE_HREF}>Apri la pagina</Link>
      </Button>
    </section>
  );
}
