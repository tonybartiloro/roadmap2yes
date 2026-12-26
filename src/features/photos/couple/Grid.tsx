"use client";

import { useState } from "react";
import { Check, Film, Image as ImageIcon, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PhotoItem } from "./data";
import { durationText, sightPill } from "./model";

const dayTime = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "long",
  day: "numeric",
  month: "long",
});
const clock = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
});

/** "sabato 12 giugno, 21:42". */
export const when = (at: string) =>
  `${dayTime.format(new Date(at))}, ${clock.format(new Date(at))}`;

export const PILL =
  "inline-flex items-center gap-1 rounded-full bg-black/68 px-2 py-0.5 text-[13px] leading-5 font-semibold text-white tabular-nums";

function stateLabel(item: PhotoItem): string | null {
  const video = item.kind === "video";
  if (item.state === "deleting") return "Da eliminare";
  if (item.sight) return sightPill(item.sight, video);
  return item.state === "ready" ? null : video ? "Nascosto" : "Nascosta";
}

/** The picture of a file, or why there is none (BR15, BR12). */
export function Picture({
  item,
  src,
  fit = "cover",
  words = false,
}: {
  item: PhotoItem;
  src: string | null;
  fit?: "cover" | "contain";
  /** Say why, where there is room for words. */
  words?: boolean;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (src && broken !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- our own route, already small
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setBroken(src)}
        className={cn("size-full", fit === "cover" ? "object-cover" : "object-contain")}
      />
    );
  }
  const Icon = item.kind === "video" ? Film : ImageIcon;
  const why = item.unreachable ? "Non raggiungibile" : "Non si vede su questo dispositivo";
  return (
    <span className="text-muted-foreground flex size-full flex-col items-center justify-center gap-2 p-2 text-center text-sm">
      <Icon className="size-7" aria-hidden />
      {words || item.unreachable ? <span>{why}</span> : null}
    </span>
  );
}

export function Tile({
  item,
  selecting,
  selected,
  current,
  leaving,
  onPress,
}: {
  item: PhotoItem;
  selecting: boolean;
  selected: boolean;
  /** Shown in the column. */
  current: boolean;
  /** Being deleted right now. */
  leaving: boolean;
  onPress: () => void;
}) {
  const state = stateLabel(item);
  const kind = item.kind === "video" ? "Video" : "Foto";
  // The name starts with the words drawn on the square, in their order (WCAG 2.5.3).
  const label =
    state || item.trial
      ? `${[state, item.trial ? "Prova" : null, item.name].filter(Boolean).join(" ")}: ${kind.toLowerCase()}, ${when(item.at)}`
      : `${kind} di ${item.name}, ${when(item.at)}`;
  const chosen = selecting ? selected : current;
  return (
    <li className="aspect-square min-w-0 [contain-intrinsic-size:auto_120px] [content-visibility:auto]">
      <button
        type="button"
        id={`foto-${item.id}`}
        onClick={onPress}
        aria-label={label}
        aria-pressed={selecting ? selected : undefined}
        aria-current={!selecting && current ? "true" : undefined}
        // a file on its way out cannot be chosen again
        disabled={leaving || (selecting && item.state === "deleting")}
        className={cn(
          "bg-muted focus-visible:ring-ring relative block size-full overflow-hidden rounded-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
          leaving && "opacity-40",
        )}
      >
        <Picture item={item} src={item.thumb} />
        {chosen ? (
          <span
            aria-hidden
            className={cn(
              "border-primary pointer-events-none absolute inset-0 rounded-md border-[3px] shadow-[inset_0_0_0_2px_var(--card)]",
              !selecting && "max-lg:hidden",
            )}
          />
        ) : null}
        {selecting && item.state !== "deleting" ? (
          <span
            aria-hidden
            className={cn(
              "absolute top-1.5 left-1.5 grid size-6 place-items-center rounded-full border-2 border-white",
              selected ? "bg-primary text-primary-foreground" : "bg-black/45",
            )}
          >
            {selected ? <Check className="size-4" /> : null}
          </span>
        ) : null}
        <span aria-hidden className="absolute top-1.5 right-1.5 flex flex-col items-end gap-1">
          {item.kind === "video" ? (
            <span className={PILL}>
              <Play className="size-3 fill-current" />
              {item.durationMs ? durationText(item.durationMs) : null}
            </span>
          ) : null}
        </span>
        <span
          aria-hidden
          className="absolute inset-x-1.5 bottom-1.5 flex flex-col items-start gap-1 text-left"
        >
          {/* the spaces draw nothing in a column: without them the words read as one */}
          {state ? <span className={cn(PILL, "max-w-full truncate")}>{state}</span> : null}{" "}
          {item.trial ? <span className={PILL}>Prova</span> : null}{" "}
          <span className={cn(PILL, "block max-w-full truncate")}>{item.name}</span>
        </span>
      </button>
    </li>
  );
}
