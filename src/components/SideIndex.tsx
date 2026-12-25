import Link from "next/link";
import { cn } from "@/lib/utils";

export interface IndexEntry {
  id: string;
  label: string;
  count?: number;
  /** Late, in wine: the label itself must say it too. */
  late?: boolean;
  /** With it the entry is a link, without it a button. */
  href?: string;
}

/**
 * The index beside a page (Opzioni, Guida, the months of Percorso): groups of rows, one current.
 * A link is `aria-current="page"`, a button `aria-current="true"`.
 */
export function SideIndex({
  label,
  groups,
  current,
  onSelect,
}: {
  label: string;
  groups: readonly { title?: string; entries: readonly IndexEntry[] }[];
  current: string | null;
  onSelect?: (id: string) => void;
}) {
  return (
    <nav aria-label={label} data-slot="side-index" className="bg-card shadow-card rounded-xl p-2">
      {groups.map((group, index) => (
        <div key={group.title ?? index} className="not-first:mt-2">
          {group.title ? (
            <p aria-hidden className="text-muted-foreground px-3 py-1 text-sm font-semibold">
              {group.title}
            </p>
          ) : null}
          <ul aria-label={group.title} className="flex flex-col">
            {group.entries.map((entry) => {
              const on = entry.id === current;
              const className = cn(
                "focus-visible:ring-ring flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left leading-5 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                on ? "bg-muted text-primary font-semibold" : "hover:bg-muted/50",
                entry.late && "text-destructive",
              );
              const content = (
                <>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{entry.label}</span>{" "}
                  {entry.count === undefined ? null : (
                    <span
                      className={cn(
                        "shrink-0 text-sm lining-nums tabular-nums",
                        !entry.late && "text-muted-foreground",
                      )}
                    >
                      {entry.count}
                    </span>
                  )}
                </>
              );
              return (
                <li key={entry.id}>
                  {entry.href !== undefined ? (
                    <Link
                      href={entry.href}
                      aria-current={on ? "page" : undefined}
                      className={className}
                    >
                      {content}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      aria-current={on ? "true" : undefined}
                      onClick={() => onSelect?.(entry.id)}
                      className={className}
                    >
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
