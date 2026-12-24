import type { ReactNode } from "react";
import { plural } from "@/components/format";
import type { GiftsSummary as Summary } from "@/domain/gifts";
import { formatEuroNb } from "@/lib/money";

const TILE = "border-border bg-card flex min-h-20 flex-col gap-0.5 rounded-lg border p-3 text-left";

function Tile({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <>
      <span className="text-muted-foreground text-sm font-semibold">{label}</span>
      <span className="text-lg leading-6 font-semibold break-words tabular-nums">{children}</span>
      {note ? <span className="text-muted-foreground text-sm">{note}</span> : null}
    </>
  );
}

/** "4 voci · € 1.250", "4 voci · prezzi non indicati", "nessuna voce" (design: Riepilogo). */
export function listValue(s: Summary): string {
  if (s.itemCount === 0) return "nessuna voce";
  const count = plural(s.itemCount, "voce", "voci");
  return s.withoutPrice === s.itemCount
    ? `${count} · prezzi non indicati`
    : `${count} · ${formatEuroNb(s.listTotalCents)}`;
}

/**
 * The four tiles above the sections (AC9): Lista, Ricevuti, Denaro ricevuto and "Da ringraziare",
 * which is a button (opens "Ricevuti" with the filter) while there is someone to thank.
 */
export function GiftsSummary({
  summary,
  onShowToThank,
}: {
  summary: Summary;
  onShowToThank: () => void;
}) {
  const partial = summary.withoutPrice > 0 && summary.withoutPrice < summary.itemCount;
  const thank = <Tile label="Da ringraziare">{summary.toThank}</Tile>;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="gifts-summary">
      <div className={TILE}>
        <Tile label="Lista" {...(partial ? { note: `${summary.withoutPrice} senza prezzo` } : {})}>
          {listValue(summary)}
        </Tile>
      </div>
      <div className={TILE}>
        <Tile
          label="Ricevuti"
          {...(summary.offListCount > 0 ? { note: `${summary.offListCount} fuori lista` } : {})}
        >
          {summary.receivedCount}
        </Tile>
      </div>
      <div className={TILE}>
        <Tile label="Denaro ricevuto">{formatEuroNb(summary.moneyCents)}</Tile>
      </div>
      {summary.toThank > 0 ? (
        <button
          type="button"
          onClick={onShowToThank}
          className={`${TILE} border-input focus-visible:ring-ring hover:bg-muted min-h-11 focus-visible:ring-2 focus-visible:outline-none`}
        >
          {thank}
        </button>
      ) : (
        <div className={TILE}>{thank}</div>
      )}
    </div>
  );
}
