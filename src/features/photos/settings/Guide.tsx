import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One thing to do. The number sits beside the words, never above them. */
export function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex min-w-0 gap-3">
      <span
        aria-hidden
        className="bg-muted text-primary inline-flex size-8 shrink-0 items-center justify-center rounded-full font-semibold tabular-nums"
      >
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
        <h2 className="font-semibold">{title}</h2>
        {children}
      </div>
    </li>
  );
}

/** A button or a label of the other site: its Italian words first, when it has them, then the English ones. */
export function En({ children, it }: { children: ReactNode; it?: string }) {
  const english = (
    <strong lang="en" className="font-semibold">
      “{children}”
    </strong>
  );
  if (!it) return english;
  return (
    <>
      <strong className="font-semibold">“{it}”</strong> ({english})
    </>
  );
}

export type Piece =
  | { label: string }
  | { field: string; value?: string }
  | { button: string; press?: boolean }
  | { menu: string; press?: boolean }
  | { choice: string; on?: boolean };

/**
 * A drawing of the screen to expect: not a picture of a real account, only the words to look for, with what to
 * press outlined: a filled button would look like one of ours.
 */
export function Drawing({ title, pieces }: { title: string; pieces: Piece[] }) {
  return (
    <figure className="border-border bg-background min-w-0 overflow-hidden rounded-lg border border-dashed">
      <figcaption className="border-border bg-muted flex items-center gap-2 border-b px-3 py-2 text-sm">
        <span aria-hidden className="flex shrink-0 gap-1">
          {[0, 1, 2].map((i) => (
            <span key={i} className="bg-muted-foreground size-2 rounded-full opacity-50" />
          ))}
        </span>
        <span className="min-w-0 break-words">Solo un disegno, qui non si preme: {title}</span>
      </figcaption>
      <div className="flex min-w-0 flex-col items-start gap-2 p-3 text-sm" lang="en">
        {pieces.map((piece, i) => {
          if ("label" in piece) {
            return (
              <p key={i} className="font-semibold">
                {piece.label}
              </p>
            );
          }
          if ("field" in piece) {
            return (
              <div key={i} className="flex w-full flex-col gap-1">
                <span className="text-muted-foreground">{piece.field}</span>
                <span className="border-input bg-surface min-h-8 rounded-md border px-2 py-1 break-all">
                  {piece.value ?? "……"}
                </span>
              </div>
            );
          }
          const press = "choice" in piece ? piece.on : piece.press;
          const text =
            "button" in piece ? piece.button : "menu" in piece ? piece.menu : piece.choice;
          return (
            <span
              key={i}
              className={cn(
                "max-w-full rounded-full border px-3 py-1 font-semibold break-words",
                press ? "border-primary text-primary ring-primary ring-1" : "border-input bg-surface",
                "menu" in piece && "rounded-md",
              )}
            >
              {"choice" in piece ? `${piece.on ? "◉" : "○"} ${text}` : text}
            </span>
          );
        })}
      </div>
    </figure>
  );
}

/** A link to the other site: a new tab, so that this page and what was typed stay. */
export function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-primary font-semibold wrap-anywhere underline"
    >
      {children}
    </a>
  );
}
