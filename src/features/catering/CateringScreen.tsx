"use client";

import { useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Printer, Send } from "lucide-react";
import { plural } from "@/components/format";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { TRAILS } from "@/components/trails";
import { cateringSheet, SHEET_TITLE, sheetHead } from "@/domain/catering";
import type { CateringData } from "./data";
import { SendSheet } from "./SendSheet";
import { SheetView } from "./SheetView";

const TABLES_HREF = "/invitati?vista=tavoli";
/** A4 upright; the paper is white in every theme, margins included (a dark colour scheme paints them). */
const PRINT_STYLE =
  "@media print { @page { size: A4 portrait; margin: 12mm; } :root { color-scheme: light !important; } html, body { background: #fff !important; } [role='status'] { display: none !important; } }";

export function CateringHeader() {
  return (
    <div className="print:hidden">
      <PageHeader
        title={SHEET_TITLE}
        trail={TRAILS["/invitati/catering"]}
        help="/invitati/catering"
      />
    </div>
  );
}

function Choice({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="flex min-h-12 flex-1 cursor-pointer items-center text-base">
        {label}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/**
 * "Foglio per il catering" (FEAT-2026-039). The two choices start off and are never remembered; the sheet, the
 * print, the PDF and the text all come from the same computation, on the phone.
 */
export function CateringScreen({ data }: { data: CateringData }) {
  const [includePending, setIncludePending] = useState(false);
  const [names, setNames] = useState(false);
  const [sending, setSending] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const answers = useMemo(() => new Map(data.answers), [data.answers]);
  const sheet = useMemo(
    () => cateringSheet(data.guests, data.tables, answers, { includePending, names }),
    [data.guests, data.tables, answers, includePending, names],
  );
  const head = useMemo(
    () =>
      sheetHead({
        couple: data.couple,
        date: data.date,
        place: data.place,
        updated: data.updated,
        pending: sheet.pending,
        includePending,
      }),
    [data, sheet.pending, includePending],
  );
  const { confirmed, pending, noWithSeat } = sheet;
  const nobody = confirmed === 0 && !(includePending && pending > 0);

  return (
    <div className="flex flex-col">
      <style>{PRINT_STYLE}</style>
      <CateringHeader />
      <div className="flex flex-col gap-4 lg:not-print:grid lg:not-print:grid-cols-[320px_minmax(0,1fr)] lg:not-print:items-start lg:not-print:gap-6">
        <div className="flex flex-col gap-3 lg:sticky lg:top-4 print:hidden">
          <p className="text-base font-semibold" data-testid="catering-summary">
            {plural(confirmed, "persona confermata", "persone confermate")}
            {pending > 0
              ? ` · ${pending} ${pending === 1 ? "non ha" : "non hanno"} ancora risposto`
              : ""}
          </p>
          {sheet.confirmedGuests === 0 && confirmed > 0 && !(includePending && pending > 0) ? (
            <p className="text-base">
              Ancora nessun invitato ha confermato: il foglio conta solo voi.
            </p>
          ) : null}
          <div className="bg-card shadow-card flex flex-col rounded-lg px-4 py-1">
            <Choice
              label="Conta anche chi non ha risposto"
              checked={includePending}
              onChange={setIncludePending}
            />
            <Choice label="Scrivi i nomi" checked={names} onChange={setNames} />
          </div>
          {nobody ? null : (
            <div className="grid grid-cols-2 gap-2">
              <Button ref={opener} type="button" onClick={() => setSending(true)}>
                <Send aria-hidden />
                Manda
              </Button>
              <Button type="button" variant="outline" onClick={() => window.print()}>
                <Printer aria-hidden />
                Stampa
              </Button>
            </div>
          )}
          {noWithSeat > 0 ? (
            <div className="bg-gold-soft rounded-lg p-4 text-base">
              <p>
                {noWithSeat === 1
                  ? "1 persona che ha detto no ha ancora un posto."
                  : `${noWithSeat} persone che hanno detto no hanno ancora un posto.`}
              </p>
              <Link
                href={TABLES_HREF}
                className="focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md font-semibold underline underline-offset-2 focus-visible:ring-2 focus-visible:outline-none"
              >
                Vai ai Tavoli
              </Link>
            </div>
          ) : null}
        </div>
        <div className="w-full max-w-[794px] min-w-0 print:max-w-none">
          {nobody ? (
            <p className="bg-card shadow-card rounded-lg p-5 text-base">
              Ancora nessuno ha confermato.
              {pending > 0 ? " Potete contare anche chi non ha ancora risposto." : ""}
            </p>
          ) : (
            <SheetView head={head} sheet={sheet} />
          )}
        </div>
      </div>
      <SendSheet
        open={sending}
        onOpenChange={setSending}
        openerRef={opener}
        head={head}
        sheet={sheet}
      />
    </div>
  );
}
