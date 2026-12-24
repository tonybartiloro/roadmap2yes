"use client";

import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveTheDateVersions } from "@/domain/invites/save-the-date";
import { changeLines, COPY } from "./copy";
import type { People } from "./SaveTheDateSheet";
import { useSaveTheDateData, useSaveTheDateSend, type SaveTheDateState } from "./use-save-the-date";

/** The sheet (preview, video) comes only when it is opened. */
const SaveTheDateSheet = lazy(() => import("./SaveTheDateSheet").then((m) => ({ default: m.SaveTheDateSheet })));

export type SaveTheDateEntry = Readonly<{
  data: SaveTheDateState;
  people: People;
  /** Opened from the address (`?scheda=save-the-date`, the link of the step). */
  openOnMount?: boolean;
  onClose?: (() => void) | undefined;
}>;

/**
 * The entry point in the Riepilogo of the Inviti tab: quiet, "Facoltativo", and nothing asks for it (AC12). With a card
 * sent that is not true any more it says so (AC10).
 */
export function SaveTheDateBlock({ data: initial, people, openOnMount = false, onClose, canWrite }: SaveTheDateEntry & { canWrite: boolean }) {
  const { data, failed, reload, setCards } = useSaveTheDateData(initial);
  const send = useSaveTheDateSend(setCards, data?.scope ?? null, data?.cards ?? []);
  const [open, setOpen] = useState(openOnMount);
  const lines = data ? changeLines(data.cards, saveTheDateVersions(people), data) : [];

  return (
    <div className="border-border flex min-w-0 flex-col items-start gap-2 rounded-md border p-3" data-testid="std-entry">
      {lines.map((line) => (
        <p key={line.event} role="note" className="text-base" data-testid="std-entry-changed">
          {`${line.text}. ${canWrite ? "Mandatene uno nuovo." : ""}`}
        </p>
      ))}
      <p className="text-muted-foreground text-sm">{`${COPY.optional}. ${COPY.intro}`}</p>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        aria-label={canWrite ? COPY.open : COPY.view}
        onClick={() => setOpen(true)}
      >
        {canWrite ? COPY.open : COPY.view}
      </Button>
      {/* a mark that failed stays said, even with the sheet closed */}
      {!open && send.unsaved.length > 0 ? (
        <p role="alert" className="text-destructive text-base">
          {send.unsaved[0]!.message} Apri il save the date per riprovare.
        </p>
      ) : null}
      {open ? (
        <Suspense fallback={null}>
          <SaveTheDateSheet
            data={data}
            failed={failed}
            reload={reload}
            send={send}
            people={people}
            canWrite={canWrite}
            onOpenChange={(next) => {
              if (next) return;
              setOpen(false);
              onClose?.();
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
