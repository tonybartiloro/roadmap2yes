"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Info } from "lucide-react";
import { toast } from "sonner";
import { AddButton } from "@/components/AddButton";
import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { Segmented } from "@/components/Segmented";
import { useWrites } from "@/components/use-writes";
import { MAX_MOMENTS, momentsFor } from "@/domain/programme";
import { focusAfterToast } from "@/features/gifts/focus-after-toast";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { deleteMomentAction, restoreMomentAction } from "./actions";
import { PROGRAMME_COLUMNS } from "./columns";
import { FirstMoments, MomentList, rowButtonId, type MomentStart } from "./MomentList";
import { GONE, MomentSheet } from "./MomentSheet";
import { PreviewCard } from "./PreviewCard";
import { ProgrammeSwitch } from "./ProgrammeSwitch";
import type { Moment, ProgrammeData, VersionedResult } from "./types";

const TITLE = "Programma della giornata";
const BACK = { href: "/invitati?vista=inviti", label: "Inviti" };
const HELP = "/invitati/programma";
const ADD_ID = "moment-add";
const STALE = "Nel frattempo qualcosa è cambiato: ho ricaricato la versione attuale.";
const VIEWS = [
  { value: "write", label: "Scrivi" },
  { value: "preview", label: "Anteprima" },
] as const;
type View = (typeof VIEWS)[number]["value"];

const addButton = () => document.querySelector<HTMLElement>(`[data-testid="${ADD_ID}"]`);

/**
 * The header of the page: three round buttons leave no room for the long title on a phone, so there it takes
 * a line of its own.
 */
export function ProgrammeHeader({ action }: { action?: React.ReactNode }) {
  return (
    <PageHeader
      title={TITLE}
      back={BACK}
      help={HELP}
      action={action}
      className="max-[519px]:flex-wrap max-[519px]:[&>h1]:order-last max-[519px]:[&>h1]:basis-full max-[519px]:[&>h1+a]:ml-auto"
    />
  );
}

/** The database has no programme yet (release in progress). */
export function ProgrammeNotReady() {
  return (
    <div className="flex flex-col">
      <ProgrammeHeader />
      <p className="bg-card shadow-card rounded-lg p-4 text-base lg:rounded-xl xl:p-5">
        Il programma non è ancora disponibile. Riprovate fra poco.
      </p>
    </div>
  );
}

export function ProgrammeLoadFailure() {
  const router = useRouter();
  return (
    <div className="flex flex-col">
      <ProgrammeHeader />
      <ErrorState title="Non riesco a caricare il programma" onRetry={() => router.refresh()} />
    </div>
  );
}

/** The couple's page of the programme: the switch and the list on one side, the preview on the other. */
export function ProgrammeScreen({
  moments,
  visible,
  canWrite,
  partyGuests,
  day,
  place,
  times,
}: ProgrammeData) {
  const router = useRouter();
  const { run } = useWrites();
  const [view, setView] = useState<View>("write");
  const [sheet, setSheet] = useState({
    open: false,
    moment: null as Moment | null,
    start: null as MomentStart | null,
    n: 0,
  });
  /** The row (or "Aggiungi") that takes the focus as soon as it is there. */
  const wanted = useRef<string | null>(null);
  const atLimit = moments.length >= MAX_MOMENTS;
  const nothingForParty =
    partyGuests && moments.length > 0 && momentsFor(moments, "party").length === 0;

  function focusNow(id: string) {
    const target = id === ADD_ID ? addButton() : document.getElementById(id);
    if (target) {
      target.focus();
      wanted.current = null;
    } else wanted.current = id;
  }

  // After the sheet: it gives the focus back to what opened it, one tick after it is gone.
  useEffect(() => {
    if (sheet.open) return;
    const timer = setTimeout(() => {
      if (wanted.current) focusNow(wanted.current);
    });
    return () => clearTimeout(timer);
  }, [sheet.open, moments]);

  function open(moment: Moment | null, start: MomentStart | null = null) {
    setView("write");
    setSheet((s) => ({ open: true, moment, start, n: s.n + 1 }));
  }

  /** A write of the list: a conflict reloads and says so, nothing is overwritten. */
  async function send(what: string, write: () => Promise<VersionedResult>) {
    let version: number | null = null;
    await run(what, async () => {
      const result = await write();
      if (result.ok) version = result.data.version;
      else if (result.code === "conflict") {
        router.refresh();
        const gone = "conflict" in result && result.conflict.current === null;
        return { ...result, message: gone ? GONE : STALE };
      }
      return result;
    });
    return version as number | null;
  }

  async function undo(moment: Moment, version: number) {
    const back = await send(`l'eliminazione di «${moment.title}»`, () =>
      restoreMomentAction({ id: moment.id, version }),
    );
    if (back === null) return;
    const row = rowButtonId(moment.id);
    focusAfterToast(
      () => focusNow(row),
      () => document.activeElement === document.getElementById(row),
    );
  }

  async function remove(moment: Moment) {
    const index = moments.findIndex((m) => m.id === moment.id);
    const next = moments[index + 1];
    const version = await send(`l'eliminazione di «${moment.title}»`, () =>
      deleteMomentAction({ id: moment.id, version: moment.version }),
    );
    if (version === null) return;
    focusNow(next ? rowButtonId(next.id) : ADD_ID);
    toast(`«${moment.title}» eliminato.`, {
      duration: UNDO_TOAST_MS,
      action: { label: "Annulla", onClick: () => void undo(moment, version) },
    });
  }

  return (
    <div className="flex flex-col" data-testid="programme-screen">
      <ProgrammeHeader
        action={
          canWrite ? (
            // a disabled fieldset disables the button inside it
            <fieldset disabled={atLimit} className="contents">
              <AddButton label="Aggiungi un momento" testId={ADD_ID} onClick={() => open(null)} />
            </fieldset>
          ) : undefined
        }
      />
      <Segmented
        label="Cosa mostrare"
        value={view}
        onChange={setView}
        options={VIEWS}
        className="mb-4 w-full lg:hidden"
      />
      <div className={PROGRAMME_COLUMNS}>
        <div className={`flex min-w-0 flex-col gap-4 ${view === "write" ? "" : "max-lg:hidden"}`}>
          <ProgrammeSwitch visible={visible} canWrite={canWrite} empty={moments.length === 0} />
          {nothingForParty ? (
            <p
              className="bg-gold-soft flex items-start gap-3 rounded-lg p-4 text-base lg:rounded-xl"
              data-testid="party-notice"
            >
              <Info aria-hidden className="text-gold-text mt-0.5 size-5 shrink-0" />
              <span className="min-w-0">
                Chi viene solo al party per ora non vede nessun momento.
              </span>
            </p>
          ) : null}
          {canWrite && atLimit ? (
            <p className="text-muted-foreground text-sm">
              Avete raggiunto i {MAX_MOMENTS} momenti.
            </p>
          ) : null}
          {moments.length === 0 ? (
            <FirstMoments
              times={times}
              canWrite={canWrite}
              onStart={(start) => open(null, start)}
            />
          ) : (
            <section aria-labelledby="moments-title">
              <h2 id="moments-title" className="sr-only">
                I momenti
              </h2>
              <MomentList moments={moments} canWrite={canWrite} onEdit={(m) => open(m)} />
            </section>
          )}
          {moments.length > 0 ? (
            // a plain link: `/giorno` is always a whole page load
            <a
              href="/giorno"
              className="text-primary flex min-h-11 items-center self-start font-semibold underline underline-offset-4"
            >
              Apri la pagina del giorno
            </a>
          ) : null}
        </div>
        <div className={`min-w-0 lg:sticky lg:top-6 ${view === "preview" ? "" : "max-lg:hidden"}`}>
          <PreviewCard moments={moments} day={day} visible={visible} />
        </div>
      </div>
      {canWrite ? (
        <MomentSheet
          key={sheet.n}
          open={sheet.open}
          onOpenChange={(next) => setSheet((s) => ({ ...s, open: next }))}
          fallbackFocus={addButton}
          moment={sheet.moment}
          start={sheet.start}
          place={place}
          visible={visible}
          onSaved={(id) => {
            wanted.current = rowButtonId(id);
          }}
          onDelete={(m) => void remove(m)}
        />
      ) : null}
    </div>
  );
}
