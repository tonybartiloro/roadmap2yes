"use client";

import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveTheDateVersions } from "@/domain/invites/save-the-date";
import { changeLines, COPY } from "./copy";
import type { People, SaveTheDateMusic } from "./SaveTheDateSheet";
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

/** Where "Vai al save the date" of the summary leads. */
export const SAVE_THE_DATE_ID = "inv-std";

/** What the entry has on screen, one for the whole tab: the notice of the summary and the box say the same. */
export function useSaveTheDateEntry(entry: SaveTheDateEntry | undefined) {
  const { data, failed, reload, setCards } = useSaveTheDateData(entry?.data ?? "error");
  const send = useSaveTheDateSend(setCards, data?.scope ?? null, data?.cards ?? []);
  if (!entry) return null;
  const changed = data ? changeLines(data.cards, saveTheDateVersions(entry.people), data) : [];
  return { entry, data, failed, reload, send, changed };
}

export type SaveTheDateLive = NonNullable<ReturnType<typeof useSaveTheDateEntry>>;

/** A card sent that is not true any more (AC10). */
export const changedSentence = (line: { text: string }, canWrite: boolean): string =>
  `${line.text}.${canWrite ? " Mandatene uno nuovo." : ""}`;

/** The entry point at the end of the Inviti tab: quiet, "Facoltativo", and nothing asks for it (AC12). */
export function SaveTheDateBlock({
  state,
  canWrite,
  music,
}: {
  state: SaveTheDateLive;
  canWrite: boolean;
  music: SaveTheDateMusic;
}) {
  const { entry, data, failed, reload, send, changed } = state;
  const { people, openOnMount = false, onClose } = entry;
  const [open, setOpen] = useState(openOnMount);

  return (
    <section
      id={SAVE_THE_DATE_ID}
      aria-labelledby={`${SAVE_THE_DATE_ID}-title`}
      tabIndex={-1}
      className="bg-card shadow-card focus-visible:ring-ring flex min-w-0 flex-col gap-3 rounded-xl p-4 focus-visible:ring-2 focus-visible:outline-none md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4 md:px-6"
      data-testid="std-entry"
    >
      <div className="min-w-0 md:flex-1 md:basis-64">
        <div className="flex flex-wrap items-center gap-x-2">
          <h2 id={`${SAVE_THE_DATE_ID}-title`} className="text-base font-semibold">
            Save the date
          </h2>
          <span className="bg-muted rounded-[12px] px-2.5 text-sm leading-5 font-semibold">{COPY.optional}</span>
        </div>
        <p className="text-muted-foreground text-sm leading-5">
          Una cartolina con la data, da mandare in chat prima dell&apos;invito.
        </p>
        {changed.map((line) => (
          <p key={line.event} role="note" className="mt-1 text-sm leading-5 font-semibold" data-testid="std-entry-changed">
            {changedSentence(line, canWrite)}
          </p>
        ))}
        {/* a mark that failed stays said, even with the sheet closed */}
        {!open && send.unsaved.length > 0 ? (
          <p role="alert" className="text-destructive mt-1 text-base">
            {send.unsaved[0]!.message} Apri il save the date per riprovare.
          </p>
        ) : null}
      </div>
      <Button
        type="button"
        variant="outline"
        className="w-full md:w-auto"
        aria-label={canWrite ? COPY.open : COPY.view}
        onClick={() => setOpen(true)}
      >
        {canWrite ? COPY.open : COPY.view}
      </Button>
      {open ? (
        <Suspense fallback={null}>
          <SaveTheDateSheet
            data={data}
            failed={failed}
            reload={reload}
            send={send}
            people={people}
            music={music}
            canWrite={canWrite}
            onOpenChange={(next) => {
              if (next) return;
              setOpen(false);
              onClose?.();
            }}
          />
        </Suspense>
      ) : null}
    </section>
  );
}
