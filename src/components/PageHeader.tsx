import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Breadcrumbs } from "./Breadcrumbs";
import { HelpLink, type HelpRoute } from "./HelpLink";
import { Skeleton } from "./Skeleton";
import type { Trail } from "./trails";
import { AddressBreadcrumbs } from "./use-trail";

const ROW = "flex min-h-12 items-center gap-2.5";

/**
 * Header of every signed-in page (design §5): the pages above (inner pages), then the h1, "Aiuto"
 * and the page action on one row. It scrolls with the page; long titles wrap. The logo is not here: the layout
 * draws it above on phones, the menu carries it from 768 px.
 */
export function PageHeader({
  title,
  trail,
  help,
  action,
  actionClassName,
  className,
}: {
  title: ReactNode;
  /** The pages above this one, from `TRAILS`. */
  trail?: Trail | undefined;
  help?: HelpRoute;
  /** At most one, usually `<AddButton>`; leave it out in read-only. */
  action?: ReactNode;
  /** For an action that is not at every width: its box would keep the gap beside "Aiuto". */
  actionClassName?: string | undefined;
  className?: string;
}) {
  const row = (
    <>
      <h1
        className={cn(
          "text-page min-w-0 flex-1 text-balance [overflow-wrap:anywhere] max-[359px]:text-[30px]",
          // with very large text the buttons go below, before a word of the title breaks
          trail && "min-w-[min(100%,5.5em)]",
        )}
      >
        {title}
      </h1>
      {help ? <HelpLink route={help} variant="round" className="print:hidden" /> : null}
      {action ? (
        <div className={cn("flex shrink-0 print:hidden", actionClassName)}>{action}</div>
      ) : null}
    </>
  );
  return trail ? (
    <header className={cn("mb-4 min-w-0 md:mb-[18px]", className)}>
      <Breadcrumbs trail={trail} />
      <div className={cn(ROW, "flex-wrap justify-end")}>{row}</div>
    </header>
  ) : (
    <header className={cn("mb-4 md:mb-[18px]", ROW, className)}>{row}</header>
  );
}

/**
 * The header while an inner page loads: the way up works already, the title is still to come (no
 * h1: the page brings it, and both are in the document for a moment). `closed`: no way out to offer.
 */
export function PageHeaderSkeleton({
  closed = false,
  className,
}: {
  closed?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 md:mb-[18px]", className)}>
      {closed ? null : <AddressBreadcrumbs />}
      <Skeleton className="h-12 w-56 max-w-full" />
    </div>
  );
}
