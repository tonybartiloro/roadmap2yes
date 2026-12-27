"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSelectedLayoutSegment } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/Skeleton";
import { useHydrated } from "@/components/use-hydrated";
import { useSteadyWide } from "@/components/use-steady-wide";
import { TRAILS } from "@/components/trails";
import type { PlainDate } from "@/lib/dates/plain-date";
import { DecisionList } from "./DecisionList";
import { Frame } from "./frame";
import type { DecisionListItem } from "./types";

/**
 * The frame of `/scelte` and `/scelte/[key]` (FEAT-2026-032): one read of the two choices, one
 * place for what must outlive the detail (the unsent notes). The part the address names is
 * always in the HTML; the rest is mounted only on a computer, in the place CSS keeps for it.
 */
export function DecisionsShell({
  items,
  today,
  costsReady,
  children,
}: {
  items: readonly DecisionListItem[];
  today: PlainDate;
  /** The estimated-costs table exists: the phone list links to it. */
  costsReady: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const segment = useSelectedLayoutSegment();
  const wide = useSteadyWide();
  const hydrated = useHydrated();
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const [sendings, setSendings] = useState<Readonly<Record<string, boolean>>>({});
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null);

  // A layout is not read again on navigation: ask, so the partner's changes arrive as before.
  const seen = useRef(pathname);
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    router.refresh();
  }, [pathname, router]);

  const frame = useMemo(
    () => ({
      draft: (key: string) => drafts[key] ?? "",
      setDraft: (key: string, text: string | ((current: string) => string)) =>
        setDrafts((all) => ({
          ...all,
          [key]: typeof text === "function" ? text(all[key] ?? "") : text,
        })),
      sending: (key: string) => sendings[key] ?? false,
      setSending: (key: string, on: boolean) => setSendings((all) => ({ ...all, [key]: on })),
      wide,
      hydrated,
      actionSlot,
    }),
    [drafts, sendings, wide, hydrated, actionSlot],
  );

  const whole = segment === null || wide;
  return (
    <Frame.Provider value={frame}>
      <div
        data-wide
        className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start xl:grid-cols-[290px_minmax(0,1fr)] xl:grid-rows-[auto_auto_1fr] min-[105rem]:grid-cols-[300px_minmax(0,1fr)_320px] min-[105rem]:grid-rows-[auto_auto]"
      >
        {whole ? (
          <PageHeader
            title="Data e location"
            trail={TRAILS["/scelte"]}
            help="/scelte"
            // the detail puts its "+" here; an empty place takes no room beside "Aiuto"
            action={<div ref={setActionSlot} />}
            actionClassName="has-[>div:empty]:hidden"
            className="mb-0 md:mb-0 lg:col-span-full"
          />
        ) : hydrated ? null : (
          <Skeleton className="hidden h-12 lg:col-span-full lg:block" />
        )}
        {whole ? (
          <DecisionList
            items={items}
            today={today}
            costsReady={costsReady}
            selected={wide ? (segment ?? "location") : null}
            wide={wide}
            className="lg:col-span-full xl:col-span-1 xl:col-start-1 xl:row-start-2"
          />
        ) : hydrated ? null : (
          <Skeleton className="hidden h-40 lg:col-span-full lg:block xl:col-span-1 xl:col-start-1 xl:row-start-2" />
        )}
        {children}
      </div>
    </Frame.Provider>
  );
}
