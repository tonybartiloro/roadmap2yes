"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { SideColumn } from "@/components/SideColumn";
import { SideIndex } from "@/components/SideIndex";
import { INFO_ITEM, OPTION_GROUPS } from "./groups";

const GROUPS = [
  ...OPTION_GROUPS.map(({ title, links }) => ({
    title,
    entries: links.map((l) => ({ id: l.href, label: l.label, href: l.href })),
  })),
  {
    entries: [
      { id: "/guida", label: "Guida", href: "/guida" },
      { id: INFO_ITEM.href, label: INFO_ITEM.label, href: INFO_ITEM.href },
    ],
  },
];

/** The entry of an address: `/altro/testi-email/invito` belongs to "Testi delle email". */
const entryOf = (pathname: string): string | null =>
  GROUPS.flatMap((g) => g.entries).find((e) => pathname === e.id || pathname.startsWith(`${e.id}/`))
    ?.id ?? null;

/**
 * The frame of the pages under `/altro` (plan §5): from 1024 px the index stays at the left while
 * the pages change, under the title each page draws (`OptionPage` places itself in the grid).
 * `/altro` is the index itself, and a forced code change offers no way out: both without frame.
 */
export function OptionsFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const forced = useSearchParams().get("obbligatorio") === "1";
  if (pathname === "/altro" || forced) return children;
  return (
    <div data-wide className="lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-x-6">
      {/* Its own scroll on a short window, with room around for the shadow of the card. */}
      <SideColumn className="lg:top-2 lg:col-start-1 lg:row-start-2 lg:-mx-4 lg:-mt-2 lg:-mb-6 lg:max-h-[calc(100dvh-0.5rem)] lg:px-4 lg:pt-2 lg:pb-6">
        <SideIndex label="Opzioni" groups={GROUPS} current={entryOf(pathname)} />
      </SideColumn>
      {children}
    </div>
  );
}
