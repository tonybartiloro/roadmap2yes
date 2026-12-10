import type { Metadata } from "next";
import Link from "next/link";
import { nameBook, type PartnerRow } from "@/features/decisions/model";
import { pageContext } from "@/features/budget/server";
import { OtherCostsPage } from "@/features/other-costs/OtherCostsPage";
import { loadCostsPage, type Db } from "@/features/other-costs/reads";

export const metadata: Metadata = { title: "Costi stimati" };

/**
 * `/budget/costi`. A static segment: it wins over `/budget/[id]`. On the old schema (table not
 * there yet) it says so and offers the way back: never a 500.
 */
export default async function OtherCostsRoute() {
  const ctx = await pageContext();
  const db = ctx.db as unknown as Db;
  // Versions first: if a cost changes in between, the older version only gives a conflict (safe).
  const versionRows = await db.from("other_costs").select("id, version").is("deleted_at", null);
  const page = await loadCostsPage(db);

  if (!page.ready) {
    return (
      <div className="flex flex-col gap-3" data-testid="other-costs-unavailable">
        <Link
          href="/budget"
          className="text-primary inline-flex min-h-11 items-center self-start underline underline-offset-4"
        >
          ← Budget
        </Link>
        <h1 className="text-2xl leading-8 font-semibold">Costi stimati</h1>
        <p className="text-muted-foreground">
          I costi stimati non sono ancora disponibili. Riprova tra poco.
        </p>
      </div>
    );
  }

  const versions: Record<string, number> = {};
  for (const row of versionRows.data ?? []) versions[row.id] = row.version;

  const partners = await db
    .from("wedding_partners")
    .select("user_id, first_name, last_name, label, slot");
  const book = nameBook((partners.data ?? []) as PartnerRow[], ctx.userId);
  const updatedBy = page.context?.setting?.updatedBy ?? null;
  return (
    <OtherCostsPage
      snapshot={page}
      versions={versions}
      partnerName={book.partner}
      writerName={updatedBy ? book.nameOf(updatedBy) : null}
    />
  );
}
