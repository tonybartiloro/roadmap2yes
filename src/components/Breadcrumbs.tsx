import Link from "next/link";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Crumb, Trail } from "./trails";

function CrumbName({ crumb: { label, wideLabel } }: { crumb: Crumb }) {
  if (!wideLabel) return label;
  return (
    <>
      <span className="lg:hidden">{label}</span>
      <span className="hidden lg:inline">{wideLabel}</span>
    </>
  );
}

function Up({ to, className }: { to: Crumb; className?: string }) {
  return (
    <Link
      href={to.href}
      className={cn(
        "glass-bead focus-visible:ring-ring inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none lg:size-9",
        className,
      )}
    >
      <ArrowLeft aria-hidden className="size-[22px] lg:size-[18px]" />
      <span className="sr-only">
        Indietro: <CrumbName crumb={to} />
      </span>
    </Link>
  );
}

/**
 * The row above the title of an inner page: the round arrow goes up one page, the names beside it
 * go to any page above. The page itself is not repeated: its title is right below.
 */
export function Breadcrumbs({ trail, className }: { trail: Trail; className?: string }) {
  const parent = trail.at(-1);
  if (!parent) return null;
  const wideParent = trail.findLast((crumb) => crumb.only !== "narrow");
  const lastShown = (crumb: Crumb) => crumb === wideParent && crumb !== parent;
  return (
    <nav
      aria-label="Pagine sopra questa"
      className={cn(
        "mb-1 flex min-h-11 items-center gap-1.5 lg:min-h-9 print:hidden",
        !wideParent && "lg:hidden",
        className,
      )}
    >
      {!wideParent || wideParent === parent ? (
        <Up to={parent} />
      ) : (
        <>
          <Up to={parent} className="lg:hidden" />
          <Up to={wideParent} className="hidden lg:inline-flex" />
        </>
      )}
      <ol className="flex min-w-0 flex-wrap items-center">
        {trail.map((crumb, index) => (
          <li
            key={crumb.href}
            className={cn("flex min-w-0 items-center", crumb.only === "narrow" && "lg:hidden")}
          >
            <Link
              href={crumb.href}
              className="text-primary focus-visible:ring-ring inline-flex min-h-11 min-w-11 items-center rounded-sm px-1.5 text-base font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none lg:min-h-9 lg:min-w-9"
            >
              <CrumbName crumb={crumb} />
            </Link>
            {index < trail.length - 1 ? (
              <ChevronRight
                aria-hidden
                className={cn(
                  "text-muted-foreground size-4 shrink-0",
                  lastShown(crumb) && "lg:hidden",
                )}
              />
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}
