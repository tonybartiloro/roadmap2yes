import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { HelpLink, type HelpRoute } from "./HelpLink";

/**
 * Header of every signed-in page (design §5): back arrow (inner pages), the h1, "Aiuto" and then
 * the page action. It scrolls with the page; long titles wrap. The logo is not here: the layout
 * draws it above on phones, the menu carries it from 768 px.
 */
export function PageHeader({
  title,
  back,
  help,
  action,
  actionClassName,
  className,
}: {
  title: ReactNode;
  /** `label` is the name of the section it goes back to. */
  back?: { href: string; label: string };
  help?: HelpRoute;
  /** At most one, usually `<AddButton>`; leave it out in read-only. */
  action?: ReactNode;
  /** For an action that is not at every width: its box would keep the gap beside "Aiuto". */
  actionClassName?: string | undefined;
  className?: string;
}) {
  return (
    <header className={cn("mb-4 flex min-h-12 items-center gap-2.5 md:mb-[18px]", className)}>
      {back ? (
        <Link
          href={back.href}
          aria-label={`Indietro: ${back.label}`}
          className="bg-card shadow-card inline-flex size-11 shrink-0 items-center justify-center rounded-full print:hidden"
        >
          <ArrowLeft aria-hidden className="size-[22px]" />
        </Link>
      ) : null}
      <h1 className="text-page min-w-0 flex-1 text-balance [overflow-wrap:anywhere] max-[359px]:text-[30px]">
        {title}
      </h1>
      {help ? <HelpLink route={help} variant="round" className="print:hidden" /> : null}
      {action ? (
        <div className={cn("flex shrink-0 print:hidden", actionClassName)}>{action}</div>
      ) : null}
    </header>
  );
}
