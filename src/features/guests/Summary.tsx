"use client";

import { useId, useState } from "react";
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
  const [adults, ...rest] = breakdown(shown).split(" · ");
  return (
    <p className="text-muted-foreground shrink-0 text-sm">
      <span aria-live="polite" data-testid="guests-count">
        <span className="text-foreground font-heading block text-[52px] leading-[46px] font-semibold md:leading-[52px] lining-nums">
          {text.slice(0, cut)}
        </span>
        {text.slice(cut)}
        {partyOnly > 0 ? (
          <span className="max-md:sr-only">, di cui {partyOnly} solo al party</span>
        ) : null}
      </span>
      {/* two fixed lines, "persone · adulti" and "bambini · neonati": the "·" between them is only read */}
      <span className="max-md:sr-only">
        <span className="whitespace-nowrap"> · {adults}</span>
        <span className="sr-only"> · </span>
        <span className="block whitespace-nowrap">{rest.join(" · ")}</span>
      </span>
    </p>
  );
}

/** The totals the phone card leaves out, first line of the "Presenze" sheet. */
export function PeopleTotals({ shown, partyOnly }: { shown: GuestCounts; partyOnly: number }) {
  return (
    <p className="text-muted-foreground text-sm">
      {breakdown(shown)}
      {partyOnly > 0 ? <span className="block">Di cui {partyOnly} solo al party</span> : null}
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
        className="text-primary focus-visible:ring-ring order-1 flex min-h-11 items-center gap-1 rounded-md text-left text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none md:max-lg:order-none min-[105rem]:order-none min-[105rem]:w-full min-[105rem]:justify-between"
      >
        Per lato
        {known ? `: ${partners.a} ${bySide.A.total} · ${partners.b} ${bySide.B.total}` : ""}
        <Chevron aria-hidden className="size-4 shrink-0" />
      </button>
      <ul
        id={panelId}
        hidden={!open}
        className="border-border order-2 flex basis-full flex-col gap-1 rounded-lg border p-3 md:max-lg:order-none md:max-lg:basis-auto min-[105rem]:order-none min-[105rem]:basis-auto"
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
