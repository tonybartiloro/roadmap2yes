"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { plural } from "@/components/format";
import { Button } from "@/components/ui/button";
import type { DietSummary as DietData } from "./summary";

function Disclosure({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="text-primary focus-visible:ring-ring -ml-2 flex min-h-11 items-center gap-1 rounded-md px-2 text-left focus-visible:ring-2 focus-visible:outline-none"
      >
        <Chevron aria-hidden className="size-5 shrink-0" />
        {label}
      </button>
      <div id={panelId} hidden={!open}>
        {open ? children : null}
      </div>
    </div>
  );
}

/**
 * "Riepilogo alimentare" (R-07 AC8): closed by default, never remembered (health data of third
 * parties). `onShowInList` sets the "Con preferenze alimentari" filter; the summary stays open.
 */
export function DietSummary({
  summary,
  onShowInList,
  inList = false,
}: {
  summary: DietData;
  onShowInList: () => void;
  /** The "Con preferenze alimentari" filter is already on: the action would change nothing. */
  inList?: boolean;
}) {
  const { yesCount, withPrefs, byDiet, notes } = summary;
  // The button replaces itself with a line once the filter is on: keep the focus in its place.
  const pressed = useRef(false);
  const doneLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (inList && pressed.current) doneLine.current?.focus();
    pressed.current = false;
  }, [inList]);
  return (
    <Disclosure label="Riepilogo alimentare">
      <div
        className="border-border bg-card flex flex-col gap-2 rounded-lg border p-3"
        data-testid="diet-summary"
      >
        {yesCount === 0 ? (
          <p className="text-base">Ancora nessun sì</p>
        ) : withPrefs === 0 ? (
          <p className="text-base">Nessuna preferenza indicata</p>
        ) : (
          <>
            <p className="text-base font-semibold">
              {plural(withPrefs, "persona", "persone")} su {yesCount} con preferenze
            </p>
            {byDiet.map((row) =>
              row.names.length === 0 ? (
                <p key={row.value} className="text-base">
                  {row.label} · 0
                </p>
              ) : (
                <Disclosure
                  key={row.value}
                  label={`${row.label} · ${row.names.length}${
                    row.partyCount > 0 ? ` (${row.partyCount} al party)` : ""
                  }`}
                >
                  <ul className="flex flex-col gap-1 pl-4 text-base">
                    {row.names.map((name, i) => (
                      <li key={`${name}-${i}`}>
                        {name}
                        {row.party[i] ? " · solo al party" : ""}
                      </li>
                    ))}
                  </ul>
                </Disclosure>
              ),
            )}
            <div className="flex flex-col gap-1">
              <p className="text-base">Allergie o altro · {notes.length}</p>
              {notes.length > 0 ? (
                <ul className="flex flex-col gap-1 pl-4 text-base">
                  {notes.map((note, i) => (
                    <li key={`${note.name}-${i}`} className="break-words">
                      {note.name}
                      {note.party ? " · solo al party" : ""}: {note.text}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <p className="text-muted-foreground text-base">
              Conta anche i neonati. Le note degli invitati sono a parte.
            </p>
            {inList ? (
              <p ref={doneLine} tabIndex={-1} className="text-base font-semibold outline-none">
                Nell&apos;elenco vedi solo loro
              </p>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  pressed.current = true;
                  onShowInList();
                }}
              >
                Mostra nell&apos;elenco
              </Button>
            )}
          </>
        )}
      </div>
    </Disclosure>
  );
}
