import type { ReactNode } from "react";
import { plural } from "@/components/format";
import type { GiftsSummary as Summary } from "@/domain/gifts";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";

/** From 1280 px each number is a card of its own, in the left column. */
const CARD = "xl:bg-card xl:shadow-card xl:rounded-xl xl:p-5";

/** "4 voci · € 1.250", "4 voci · prezzi non indicati", "nessuna voce" (design: Riepilogo). */
export function listValue(s: Summary): { count: string; amount: string | null } {
  if (s.itemCount === 0) return { count: "nessuna voce", amount: null };
  return {
    count: plural(s.itemCount, "voce", "voci"),
    amount: s.withoutPrice === s.itemCount ? "prezzi non indicati" : formatEuroNb(s.listTotalCents),
  };
}

function Tile({ label, value, notes }: { label: ReactNode; value: ReactNode; notes?: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col", CARD)}>
      <span className="text-muted-foreground text-sm">{label}</span>
      <span className="xl:font-heading text-lg font-semibold break-words lining-nums tabular-nums xl:text-[1.75rem] xl:leading-9">
        {value}
      </span>
      {notes ? <span className="text-muted-foreground text-sm">{notes}</span> : null}
    </div>
  );
}

/**
 * The numbers of the list (AC9): the gifts still to thank in large, a button that opens "Ricevuti"
 * with the filter, then Lista, Ricevuti and Denaro. One gold card below 1280 px, separate cards in
 * the left column from there.
 */
export function GiftsSummary({
  summary,
  onShowToThank,
}: {
  summary: Summary;
  onShowToThank: () => void;
}) {
  const partial = summary.withoutPrice > 0 && summary.withoutPrice < summary.itemCount;
  const gold = summary.toThank > 0;
  const list = listValue(summary);
  const block = "col-span-3 mb-3 border-b pb-3 xl:m-0 xl:border-0";
  return (
    <div
      data-testid="gifts-summary"
      className={cn(
        "shadow-card grid grid-cols-3 gap-x-3 rounded-lg p-4 lg:rounded-xl",
        "xl:flex xl:flex-col xl:gap-4 xl:bg-transparent xl:p-0 xl:shadow-none",
        gold ? "bg-gold-soft" : "bg-card",
      )}
    >
      {gold ? (
        <button
          type="button"
          onClick={onShowToThank}
          className={cn(
            block,
            "border-gold/40 focus-visible:ring-ring flex min-h-11 flex-wrap items-baseline gap-x-3 text-left focus-visible:ring-2 focus-visible:outline-none",
            "xl:bg-gold-soft xl:shadow-card xl:flex-col xl:items-start xl:rounded-xl xl:p-5",
          )}
        >
          {/* The words come first for the name of the button; the number is drawn before them. */}
          <span className="text-gold-text order-2 text-lg font-semibold lowercase">
            Da ringraziare
          </span>
          <span className="font-heading order-1 text-[3.25rem] leading-none font-semibold">
            {summary.toThank}
          </span>
          <span className="text-primary order-3 ml-auto font-semibold xl:mt-2 xl:ml-0">
            {summary.toThank === 1 ? "Mostralo" : "Mostrali"}
          </span>
        </button>
      ) : summary.receivedCount > 0 ? (
        <p className={cn(block, "border-border font-semibold", CARD)}>Hai ringraziato tutti.</p>
      ) : null}
      <Tile
        label="Lista"
        value={
          <>
            {list.count}
            {list.amount ? (
              <>
                <span className="sr-only"> · </span>
                <span className="text-muted-foreground block font-sans text-sm leading-5 font-normal">
                  {list.amount}
                </span>
              </>
            ) : null}
          </>
        }
        notes={partial ? `${summary.withoutPrice} senza prezzo` : null}
      />
      <Tile
        label="Ricevuti"
        value={summary.receivedCount}
        notes={summary.offListCount > 0 ? `${summary.offListCount} fuori lista` : null}
      />
      <Tile
        label={
          <>
            Denaro<span className="sr-only"> ricevuto</span>
          </>
        }
        value={formatEuroNb(summary.moneyCents)}
      />
    </div>
  );
}
