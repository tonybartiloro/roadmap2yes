import type { ReactNode } from "react";
import { Arrive } from "@/components/motion/PageMotion";
import { PageHeader, PageHeaderSkeleton } from "@/components/PageHeader";
import { TRAILS, type Trail } from "@/components/trails";
import type { HelpRoute } from "@/components/HelpLink";
import { cn } from "@/lib/utils";

/** Every option is right below Opzioni. */
const BELOW_OPTIONS = TRAILS["/altro/info"];
const FULL_ROW = "lg:col-span-2 lg:col-start-1 lg:row-start-1";

/**
 * A page of Opzioni: the header over the whole width, then the content at a readable width, beside
 * the index of `OptionsFrame` from 1024 px.
 */
export function OptionPage({
  title,
  trail = BELOW_OPTIONS,
  help,
  loading,
  className,
  children,
}: {
  title: string;
  /** Only for a page below another option. `null`: no way out to offer (forced code change). */
  trail?: Trail | null | undefined;
  help?: HelpRoute;
  /** The page is a skeleton: what is being loaded, for who listens. */
  loading?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <>
      {loading ? (
        <PageHeaderSkeleton closed={trail === null} className={FULL_ROW} />
      ) : (
        <PageHeader
          title={title}
          trail={trail ?? undefined}
          {...(help ? { help } : {})}
          className={FULL_ROW}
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
