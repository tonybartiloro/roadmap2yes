"use client";

import { usePathname } from "next/navigation";
import { SideIndex } from "@/components/SideIndex";
import { OVERVIEW_SLUG, type GuideIndexEntry } from "./markdown";

export function GuideSideIndex({ entries }: { entries: readonly GuideIndexEntry[] }) {
  const pathname = usePathname();
  return (
    <SideIndex
      label="Pagine della Guida"
      current={pathname === "/guida" ? OVERVIEW_SLUG : pathname.slice("/guida/".length)}
      groups={[
        {
          entries: entries.map(({ slug, label }) => ({
            id: slug,
            label,
            href: `/guida/${slug}`,
          })),
        },
      ]}
    />
  );
}
