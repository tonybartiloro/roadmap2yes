import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

/**
 * A row of Opzioni and Guida: icon in a circle, text, arrow, in three fixed columns. The whole row
 * is the link, so `detail` and `extra` hold no control. Card and dividers are the list's.
 */
export function OptionRow({
  href,
  icon,
  title,
  detail,
  extra,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  detail?: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <Link
      href={href}
      data-slot="option-row"
      className="focus-visible:ring-ring hover:bg-muted/50 grid min-h-11 grid-cols-[2.5rem_minmax(0,1fr)_1.25rem] items-center gap-3 px-4 py-3 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
    >
      <span
        aria-hidden
        className="bg-muted grid size-10 place-items-center rounded-full [&>svg]:size-5"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
        <span className="font-semibold">{title}</span>{" "}
        {detail ? <span className="text-muted-foreground text-sm">{detail}</span> : null}
        {extra ? <span className="mt-1 block">{extra}</span> : null}
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-5" />
    </Link>
  );
}
