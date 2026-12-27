"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSelectedLayoutSegment } from "next/navigation";
import { isWideNow } from "@/components/SideColumn";
import { Skeleton } from "@/components/Skeleton";
import { useHydrated } from "@/components/use-hydrated";
import { useSteadyWide } from "@/components/use-steady-wide";
import { budgetTotals } from "@/domain/budget";
import type { CostsSummary } from "@/features/other-costs/types";
import type { SupplierNames, SupplierRead } from "@/features/suppliers/types";
import type { PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { BudgetOverview } from "./BudgetOverview";
import { categoryLines } from "./CategoriesCard";
import { budgetInput } from "./model";
import type { BudgetSnapshot } from "./types";

/** Pages of Soldi that are not a category. */
const PAGES = ["/budget/costi", "/budget/fornitori", "/budget/pagamenti"];

export interface Money {
  snapshot: BudgetSnapshot;
  today: PlainDate;
  canWrite: boolean;
  /** The category of the right column on a computer, `null` with no category at all. */
  selectedId: string | null;
}

const MoneyContext = createContext<Money | null>(null);

export function useMoney(): Money {
  const money = useContext(MoneyContext);
  if (!money) throw new Error("useMoney outside MoneyShell");
  return money;
}

/**
 * The frame of `/budget` and `/budget/[id]` (plan §3): one read, two pages. The part the address
 * names is always in the HTML; the other is mounted only on a computer, in the place CSS keeps for
 * it. Below 1024 px they are the two pages of before.
 */
export function MoneyShell({
  snapshot,
  today,
  costs,
  canWrite,
  suppliers,
  children,
}: Omit<Money, "selectedId"> & {
  costs: CostsSummary;
  /** Absent = no "Fornitori" row. */
  suppliers?: SupplierRead<SupplierNames>;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const segment = useSelectedLayoutSegment();
  const wide = useSteadyWide();
  const hydrated = useHydrated();

  // A layout is not read again on navigation: ask, so the partner's changes arrive as before.
  const seen = useRef(pathname);
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    router.refresh();
  }, [pathname, router]);

  // On `/budget` the biggest category at opening stays chosen while it exists.
  const lines = categoryLines(snapshot, budgetTotals(budgetInput(snapshot)));
  const [first, setFirst] = useState<string | null>(() => lines[0]?.categoryId ?? null);
  const kept = lines.some((c) => c.categoryId === first) ? first : (lines[0]?.categoryId ?? null);
  if (kept !== first) setFirst(kept);
  const selectedId = segment ?? kept;

  const onCategory = segment !== null;

  // A phone goes back to where it left /budget: "Indietro" is a link like any other, and the
  // browser's own back restores a position taken from the short category page. Put back once, a
  // frame after the list is there again, so after the browser; no browser setting is touched.
  const leftAt = useRef<number | null>(null);
  // With the fold open the list is taller: it has to come back open, or the offset is wrong.
  const [foldOpen, setFoldOpen] = useState(false);
  useLayoutEffect(() => {
    if (segment !== null || leftAt.current === null) return;
    const top = leftAt.current;
    leftAt.current = null;
    requestAnimationFrame(() => window.scrollTo(0, top));
  }, [segment]);

  // The column has its own scroll: a new category starts at its top.
  const column = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (column.current) column.current.scrollTop = 0;
  }, [selectedId]);

  return (
    <MoneyContext.Provider value={{ snapshot, today, canWrite, selectedId }}>
      <div
        data-wide
        onClickCapture={(event) => {
          const link = (event.target as Element).closest('a[href^="/budget/"]');
          const href = link?.getAttribute("href");
          const toCategory = href && !PAGES.some((page) => href.startsWith(page));
          if (!toCategory || onCategory || isWideNow()) return;
          leftAt.current = window.scrollY;
          setFoldOpen(
            event.currentTarget.querySelector('[data-fold][aria-expanded="true"]') !== null,
          );
        }}
        className="flex flex-col gap-4 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start xl:grid-cols-[360px_minmax(0,1fr)] min-[105rem]:grid-cols-[420px_400px_minmax(0,1fr)]"
      >
        {!onCategory || wide ? (
          <BudgetOverview
            snapshot={snapshot}
            today={today}
            costs={costs}
            {...(suppliers ? { suppliers } : {})}
            canWrite={canWrite}
            selectedId={wide ? selectedId : null}
            foldOpen={foldOpen}
          />
        ) : hydrated ? null : (
          <>
            <Skeleton className="hidden h-12 lg:col-span-full lg:block" />
            <Skeleton className="hidden h-72 lg:col-span-full lg:block min-[105rem]:col-span-1" />
            <Skeleton className="hidden h-96 lg:block" />
          </>
        )}
        <div
          ref={column}
          data-motion-column=""
          className={cn(
            // Always in view beside a long list; the padding leaves room for the card's shadow.
            "min-w-0 lg:sticky lg:top-2 lg:-mx-4 lg:-mt-2 lg:-mb-6 lg:max-h-[calc(100dvh-0.5rem)] lg:self-start lg:overflow-y-auto lg:px-4 lg:pt-2 lg:pb-6",
            !onCategory && "hidden lg:block",
            // before the rest is mounted the column is not where it will be: not shown yet
            onCategory && !hydrated && "lg:invisible",
          )}
        >
          {children}
        </div>
      </div>
    </MoneyContext.Provider>
  );
}
