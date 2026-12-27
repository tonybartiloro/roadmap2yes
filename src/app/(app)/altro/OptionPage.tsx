import type { ReactNode } from "react";
import { Arrive } from "@/components/motion/PageMotion";
import { PageHeader } from "@/components/PageHeader";
import { OPTIONS_SECTION_LABEL } from "@/components/section-label";
import { Skeleton } from "@/components/Skeleton";
import type { HelpRoute } from "@/components/HelpLink";
import { cn } from "@/lib/utils";

const TO_OPTIONS = { href: "/altro", label: OPTIONS_SECTION_LABEL };

/**
 * A page of Opzioni: the header over the whole width, then the content at a readable width, beside
 * the index of `OptionsFrame` from 1024 px. There the index is the way back, so the arrow hides.
 */
export function OptionPage({
  title,
  back = TO_OPTIONS,
  help,
  loading,
  className,
  children,
}: {
  title: string;
  /** `null`: no way back to offer (forced code change). */
  back?: { href: string; label: string } | null;
  help?: HelpRoute;
  /** The page is a skeleton: what is being loaded, for who listens. */
  loading?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <>
      {loading ? (
        // No h1 here: the page being loaded brings it, and both are in the document for a moment.
        <div className="mb-4 flex min-h-12 items-center md:mb-[18px] lg:col-span-2 lg:col-start-1 lg:row-start-1">
          <Skeleton className="h-9 w-56 max-w-full" />
        </div>
      ) : (
        <PageHeader
          title={title}
          {...(back ? { back } : {})}
          {...(help ? { help } : {})}
          className="lg:col-span-2 lg:col-start-1 lg:row-start-1 lg:[&>a[aria-label^='Indietro']]:hidden"
        />
      )}
      <div
        className={cn(
          "flex max-w-[760px] min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-2",
          className,
        )}
        {...(loading ? { role: "status", "aria-busy": true, "aria-label": loading } : {})}
        data-motion-column=""
      >
        {loading ? <Arrive /> : null}
        {children}
      </div>
    </>
  );
}
