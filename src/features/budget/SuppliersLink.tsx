import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";
import { plural } from "@/components/format";
import type { SupplierNames, SupplierRead } from "@/features/suppliers/types";
import { formatEuroNb, type Cents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { AMOUNT, CARD_BOX } from "./parts";

/**
 * The "Fornitori" row of Soldi: how many, and Soldi's own "Ancora da pagare". On a failed read it
 * has no figure; on the old schema (`off`) it is not there.
 */
export function SuppliersLink({
  suppliers,
  remaining,
  className,
}: {
  suppliers: SupplierRead<SupplierNames>;
  remaining: Cents;
  className?: string;
}) {
  if (suppliers.status === "off") return null;
  const count = suppliers.status === "ready" ? Object.keys(suppliers.data).length : null;
  // No aria-label: the visible text forms the accessible name, in order (WCAG 2.5.3).
  return (
    <Link
      href="/budget/fornitori"
      data-testid="suppliers-link"
      className={cn(
        CARD_BOX,
        "focus-visible:ring-ring flex min-h-11 items-center gap-3 px-5 py-4 transition-shadow hover:shadow-[0_2px_4px_rgb(0_0_0/0.06),0_12px_30px_rgb(0_0_0/0.1)] focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none",
        className,
      )}
    >
      <span aria-hidden className="bg-muted grid size-10 shrink-0 place-items-center rounded-full">
        <Users className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-semibold">Fornitori</span>
          {count ? (
            <span className="text-muted-foreground ml-auto text-sm">
              {plural(count, "fornitore", "fornitori")}
            </span>
          ) : null}
        </span>
        {count === 0 ? <span className="text-muted-foreground text-sm">Nessuno ancora</span> : null}
        {count ? (
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-muted-foreground text-sm">Ancora da pagare</span>
            <span className={cn(AMOUNT, "ml-auto font-semibold")}>{formatEuroNb(remaining)}</span>
          </span>
        ) : null}
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
    </Link>
  );
}
