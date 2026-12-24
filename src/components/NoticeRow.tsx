import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A one-line notice card: icon in a circle, title, detail, arrow (design §3). The whole card is a
 * link (`href`) or a button (`onClick`, from a client component); with neither it is plain text.
 * `fault` turns the circle wine.
 */
export function NoticeRow({
  icon,
  title,
  detail,
  href,
  onClick,
  actionLabel,
  tone = "default",
  className,
}: {
  icon: ReactNode;
  title: string;
  detail?: ReactNode;
  href?: string;
  onClick?: () => void;
  /** Written instead of the arrow, e.g. "Controlla". */
  actionLabel?: string;
  tone?: "default" | "fault";
  className?: string;
}) {
  const interactive = Boolean(href || onClick);
  const classes = cn(
    "bg-card shadow-card flex min-h-[72px] w-full items-center gap-3 rounded-lg p-4 text-left lg:rounded-xl",
    interactive &&
      "transition-shadow hover:shadow-[0_2px_4px_rgb(0_0_0/0.06),0_12px_30px_rgb(0_0_0/0.1)] motion-reduce:transition-none",
    className,
  );
  const body = (
    <>
      <span
        aria-hidden
        data-slot="notice-icon"
        className={cn(
          "grid size-[42px] shrink-0 place-items-center rounded-full [&_svg]:size-5",
          tone === "fault" ? "bg-wine-soft text-destructive" : "bg-soft text-foreground",
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className="block font-semibold">{title}</span>
        {detail ? <span className="text-muted-foreground block text-sm">{detail}</span> : null}
      </span>
      {actionLabel ? (
        <span className="text-primary shrink-0 font-semibold">{actionLabel}</span>
      ) : interactive ? (
        <ChevronRight aria-hidden className="size-5 shrink-0" />
      ) : null}
    </>
  );
  if (href) {
    return (
      <Link href={href} data-slot="notice-row" className={classes}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} data-slot="notice-row" className={classes}>
        {body}
      </button>
    );
  }
  return (
    <div data-slot="notice-row" className={classes}>
      {body}
    </div>
  );
}
