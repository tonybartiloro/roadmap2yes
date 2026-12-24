"use client";

import { Fragment, useId, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { peopleSummary, SIDE_KEYS, type GuestCounts, type SideKey } from "@/domain/guests";
import { plural } from "@/components/format";
import { breakdown, sideText, type PartnerNames } from "./view";

const sideKeyText = (key: SideKey, partners: PartnerNames) =>
  key === "none" ? "Non indicato" : sideText(key, partners);

/**
 * The big number of the summary (AC8): "42 persone", with filters "12 di 42 persone"; from 768 px
 * "· 30 adulti · 8 bambini · 4 neonati" under it, for the people shown. Infants are in the total.
 */
export function PeopleNumber({
  total,
  shown,
  partyOnly = 0,
}: {
  total: GuestCounts;
  /** The people the current filters show (equal to `total` without filters). */
  shown: GuestCounts;
  /** Among the people shown, those "Solo al party": "42 persone, di cui 10 solo al party". */
  partyOnly?: number;
}) {
  const text = peopleSummary(shown.total, total.total);
  const cut = text.indexOf(" ");
  return (
    <p className="text-muted-foreground shrink-0 text-sm md:max-w-56">
      <span aria-live="polite" data-testid="guests-count">
        <span className="text-foreground font-heading block text-[52px] leading-[52px] font-semibold lining-nums">
          {text.slice(0, cut)}
        </span>
        {text.slice(cut)}
        {partyOnly > 0 ? (
          <span className="max-md:sr-only">, di cui {partyOnly} solo al party</span>
        ) : null}
      </span>
      <span className="max-md:sr-only">
        {" "}
        ·{" "}
        {breakdown(shown)
          .split(" · ")
          .map((part, i, all) => (
            <Fragment key={part}>
              <span className="whitespace-nowrap">{part}</span>
              {i < all.length - 1 ? " · " : ""}
            </Fragment>
          ))}
      </span>
    </p>
  );
}

/** "Per lato: Jolanda 44 · Tito 37", opening the numbers of each side (always over the whole list). */
export function SideSummary({
  bySide,
  partners,
  open: controlled,
  onOpenChange,
}: {
  bySide: Record<SideKey, GuestCounts>;
  partners: PartnerNames;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const panelId = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  const known = bySide.A.total + bySide.B.total > 0;
  return (
    <div className="contents">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (onOpenChange ? onOpenChange(!open) : setOwn(!open))}
        className="text-primary focus-visible:ring-ring order-1 flex min-h-11 items-center gap-1 rounded-md text-left text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none"
      >
        Per lato
        {known ? `: ${partners.a} ${bySide.A.total} · ${partners.b} ${bySide.B.total}` : ""}
        <Chevron aria-hidden className="size-4 shrink-0" />
      </button>
      <ul
        id={panelId}
        hidden={!open}
        className="border-border order-2 flex basis-full flex-col gap-1 rounded-lg border p-3"
      >
        {SIDE_KEYS.map((key) => {
          const counts = bySide[key];
          return (
            <li key={key} className="flex flex-col text-base" data-testid={`side-${key}`}>
              <span className="font-semibold">
                {sideKeyText(key, partners)}: {plural(counts.total, "persona", "persone")}
              </span>
              <span className="text-muted-foreground text-sm">{breakdown(counts)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
