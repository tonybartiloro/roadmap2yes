"use client";

import { useId, useMemo, type ReactNode } from "react";
import { Check } from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { InviteCard } from "../public/InviteCard";
import { STYLES, palettesOf, sampleContent, STYLES_BY_EVENT, isPaletteNumber, type InviteContent, type InviteEvent, type PaletteNumber, type StyleId } from "@/domain/invites";
import { cn } from "@/lib/utils";

/**
 * A choice drawn as a card: a real radio (arrows, one tab stop) inside a label that is at least 44 px tall.
 * The mark of the chosen one is the filled radio AND a thicker border; the name is always written.
 */
export function Choice({ value, checked, disabled, children }: { value: string; checked: boolean; disabled?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        "bg-card flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-lg border-input has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-2",
        checked ? "border-primary border-4 p-[9px]" : "border-2 p-[11px]",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <RadioGroupItem id={id} value={value} disabled={disabled} />
      <span className="flex min-w-0 flex-1 items-center gap-3">{children}</span>
    </label>
  );
}

/** Matrimonio | Party. */
export function EventSwitch({ event, onChange, disabled, label = "Invito per" }: { event: InviteEvent; onChange: (event: InviteEvent) => void; disabled?: boolean; label?: string }) {
  return (
    <RadioGroup
      aria-label={label}
      value={event}
      onValueChange={(next) => (next === "wedding" || next === "party") && onChange(next)}
      className="grid-cols-2"
      disabled={disabled}
    >
      <Choice value="wedding" checked={event === "wedding"} {...(disabled ? { disabled } : {})}>
        <span className="font-medium">Matrimonio</span>
      </Choice>
      <Choice value="party" checked={event === "party"} {...(disabled ? { disabled } : {})}>
        <span className="font-medium">Party</span>
      </Choice>
    </RadioGroup>
  );
}

/** What a tile shows instead of the sample invitation; null = the sample. Memoize it. */
type CardOf = (style: StyleId, palette: PaletteNumber) => InviteContent | null;

/** A style as a card: the still card of that style in its colours, scaled down, and the name below. */
function StyleTile({ id, event, palette, checked, disabled, cardOf }: { id: StyleId; event: InviteEvent; palette: PaletteNumber; checked: boolean; disabled?: boolean; cardOf?: CardOf }) {
  const htmlId = useId();
  const content = useMemo(
    () => cardOf?.(id, palette) ?? sampleContent(event, { style: id, palette }),
    [cardOf, event, id, palette],
  );
  return (
    <label
      htmlFor={htmlId}
      className={cn(
        "bg-card has-[:focus-visible]:ring-ring flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-lg border-input has-[:focus-visible]:ring-2",
        checked ? "border-primary border-4 p-[5px]" : "border-2 p-[7px]",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <RadioGroupItem id={htmlId} value={id} disabled={disabled} className="sr-only" />
      <span className="relative block aspect-[4/5] w-full overflow-hidden rounded-sm border" aria-hidden>
        <span className="pointer-events-none absolute inset-0 block overflow-hidden" inert>
          <InviteCard content={content} />
        </span>
        {checked ? (
          <span className="bg-primary text-primary-foreground absolute top-1 right-1 flex size-6 items-center justify-center rounded-full">
            <Check className="size-4" />
          </span>
        ) : null}
      </span>
      <span className="pb-1 text-center text-sm leading-tight font-medium break-words">{STYLES[id].name}</span>
    </label>
  );
}

/** A name that keeps the room of its bold form: choosing it moves nothing. */
function SteadyName({ name, checked }: { name: string; checked: boolean }) {
  return (
    <span className="grid min-w-0 text-center text-sm leading-5 break-words">
      <span aria-hidden className="invisible col-start-1 row-start-1 font-semibold">
        {name}
      </span>
      <span className={cn("col-start-1 row-start-1", checked ? "text-foreground font-semibold" : "text-muted-foreground")}>
        {name}
      </span>
    </span>
  );
}

const ring = "shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--primary)]";
const focusRing = "group-has-[:focus-visible]:outline-ring group-has-[:focus-visible]:outline-2 group-has-[:focus-visible]:outline-offset-[6px]";

/** `StyleTile` of the Inviti tab: the chosen one has a ring outside the picture, so nothing moves. */
function PictureTile({ id, event, palette, checked, disabled, cardOf }: { id: StyleId; event: InviteEvent; palette: PaletteNumber; checked: boolean; disabled?: boolean; cardOf?: CardOf }) {
  const htmlId = useId();
  const content = useMemo(
    () => cardOf?.(id, palette) ?? sampleContent(event, { style: id, palette }),
    [cardOf, event, id, palette],
  );
  return (
    <label htmlFor={htmlId} className={cn("group flex min-w-0 cursor-pointer flex-col gap-2", disabled && "cursor-not-allowed opacity-60")}>
      <RadioGroupItem id={htmlId} value={id} disabled={disabled} className="sr-only" />
      <span
        className={cn("relative block aspect-[4/5] w-full rounded-md", checked ? ring : "shadow-[0_0_0_1px_var(--border)]", focusRing)}
        aria-hidden
      >
        <span className="pointer-events-none absolute inset-0 block overflow-hidden rounded-md" inert>
          <InviteCard content={content} />
        </span>
        {checked ? (
          <span className="bg-primary text-primary-foreground absolute top-2 right-2 flex size-6 items-center justify-center rounded-full">
            <Check className="size-4" />
          </span>
        ) : null}
      </span>
      <SteadyName name={STYLES[id].name} checked={checked} />
    </label>
  );
}

/** A colour as a circle split in its two dots, with the name below. */
function Swatch({ value, name, dots, checked, disabled }: { value: string; name: string; dots: readonly [string, string]; checked: boolean; disabled?: boolean }) {
  const htmlId = useId();
  return (
    <label htmlFor={htmlId} className={cn("group flex min-w-0 cursor-pointer flex-col items-center gap-1.5", disabled && "cursor-not-allowed opacity-60")}>
      <RadioGroupItem id={htmlId} value={value} disabled={disabled} className="sr-only" />
      <span className={cn("block size-11 rounded-full", checked && ring, focusRing)} aria-hidden>
        <span
          className="block size-full rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.2)]"
          style={{ background: `linear-gradient(90deg, ${dots[0]} 50%, ${dots[1]} 50%)` }}
        />
      </span>
      <SteadyName name={name} checked={checked} />
    </label>
  );
}

const dot ="inline-block size-5 shrink-0 rounded-full border border-black/30 dark:border-white/40";

/**
 * Three styles per event, four or five colours per style. `remembered` is the colour last used with each style in this
 * session: going back to a style finds its colour again. Dots and swatches are decoration, the names are text.
 */
export function StylePicker({
  event,
  style,
  palette,
  remembered,
  onChange,
  disabled,
  note = "Stile e colori valgono per tutti gli inviti di questo evento.",
  cardOf,
  look,
}: {
  /** "tiles" = the Inviti tab (FEAT-2026-030): pictures and colour circles, no note. Absent = as in the sheets. */
  look?: "tiles";
  event: InviteEvent;
  style: StyleId;
  palette: PaletteNumber;
  remembered: Readonly<Partial<Record<StyleId, PaletteNumber>>>;
  onChange: (style: StyleId, palette: PaletteNumber) => void;
  disabled?: boolean;
  /** The line under the colours: what the choice is for. */
  note?: string;
  cardOf?: CardOf;
}) {
  const current = STYLES[style];
  const colours = palettesOf(current);
  const off = disabled ? { disabled } : {};
  const styleLabel = useId();
  const colourLabel = useId();
  const tiles = look === "tiles";
  const Tile = tiles ? PictureTile : StyleTile;
  const groupLabel = tiles ? "text-sm leading-5 font-semibold" : "text-base font-medium";
  return (
    <div className={cn("flex flex-col", tiles ? "gap-5" : "gap-4")}>
      <div className={cn("flex min-w-0 flex-col", tiles ? "gap-1.5" : "gap-2")}>
        <p id={styleLabel} className={groupLabel}>
          Stile
        </p>
        <RadioGroup
          aria-labelledby={styleLabel}
          value={style}
          onValueChange={(next) => {
            const found = STYLES_BY_EVENT[event].find((id) => id === next);
            if (found) onChange(found, remembered[found] ?? 1);
          }}
          className={cn("grid-cols-3", tiles ? "gap-2 md:gap-3" : "gap-2")}
          {...off}
        >
          {STYLES_BY_EVENT[event].map((id) => (
            <Tile
              key={id}
              id={id}
              event={event}
              palette={id === style ? palette : (remembered[id] ?? 1)}
              checked={id === style}
              {...(cardOf ? { cardOf } : {})}
              {...off}
            />
          ))}
        </RadioGroup>
      </div>
      <div className={cn("flex min-w-0 flex-col", tiles ? "@container gap-1.5" : "gap-2")}>
        <p id={colourLabel} className={groupLabel}>
          {tiles ? "Colori" : `Colori di ${current.name}`}
        </p>
        <RadioGroup
          aria-labelledby={colourLabel}
          value={String(palette)}
          onValueChange={(next) => {
            const n = Number(next);
            if (isPaletteNumber(n)) onChange(style, n);
          }}
          // two in a row only where a name fits beside its dots: inside a column the page width says nothing
          className={
            // five stand in one row only where the longest name fits (the box decides, not the page): else under the three
            // pictures of the styles, in their columns
            tiles
              ? cn("gap-x-2 gap-y-3 md:gap-x-3", colours.length > 4 ? "grid-cols-3 @min-[28rem]:grid-cols-5" : "grid-cols-2 min-[360px]:grid-cols-4")
              : "grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]"
          }
          {...off}
        >
          {colours.map(({ palette: n, def }) => {
            if (tiles) return <Swatch key={n} value={String(n)} name={def.name} dots={def.dots} checked={n === palette} {...off} />;
            return (
              <Choice key={n} value={String(n)} checked={n === palette} {...off}>
                <span aria-hidden className="flex shrink-0 -space-x-1">
                  <span className={dot} style={{ background: def.dots[0] }} />
                  <span className={dot} style={{ background: def.dots[1] }} />
                </span>
                <span className="font-medium break-words">{def.name}</span>
              </Choice>
            );
          })}
        </RadioGroup>
      </div>
      {tiles ? null : <p className="text-muted-foreground text-sm">{note}</p>}
    </div>
  );
}
