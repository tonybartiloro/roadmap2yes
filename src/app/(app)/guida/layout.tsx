import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { SideColumn } from "@/components/SideColumn";
import { TRAILS } from "@/components/trails";
import { GuideShell } from "@/features/guide/FocusHeading";
import { GuideSideIndex } from "@/features/guide/GuideSideIndex";
import { loadGuide } from "@/features/guide/source";

/**
 * Persists across Guide pages: FocusHeading can tell "from another Guide page" from the rest, and
 * from 1024 px the title and the index never move.
 */
export default async function GuideLayout({ children }: { children: ReactNode }) {
  // a layout is outside its segment's error page: on failure the page below reports it
  const index = await loadGuide().then(
    (guide) => guide.index,
    () => [],
  );
  return (
    <GuideShell>
      <div
        data-wide=""
        className="lg:grid lg:grid-cols-[16.25rem_minmax(0,1fr)] lg:items-start lg:gap-x-6 lg:gap-y-[18px]"
      >
        <div className="hidden lg:col-span-2 lg:block">
          <Breadcrumbs trail={TRAILS["/guida"]} />
          <p className="font-heading text-page flex min-h-12 items-center [font-weight:var(--font-heading-weight,600)]">
            Guida
          </p>
        </div>
        {/* fits under the title too, so a low window never scrolls the page to reach an entry */}
        <SideColumn className="lg:bg-card lg:shadow-card lg:max-h-[calc(100dvh-9.125rem)] lg:rounded-xl">
          <GuideSideIndex entries={index} />
        </SideColumn>
        <div className="min-w-0" data-motion-column="">
          {children}
        </div>
      </div>
    </GuideShell>
  );
}
