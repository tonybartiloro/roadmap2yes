"use client";

/**
 * "La pagina del matrimonio": one row per section of the guests' page. A part opens in a sheet on a
 * phone and in the column on the right on a computer (ADR-0016); the other sections keep their own
 * page and their own switch.
 */
import { startTransition, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { isWideNow, SideColumn } from "@/components/SideColumn";
import { useSteadyWide } from "@/components/use-steady-wide";
import { useWrites } from "@/components/use-writes";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { TRAILS } from "@/components/trails";
import { PAGE_PARTS, type PagePart } from "@/domain/page/contract";
import { SheetFrame } from "@/features/suppliers/SheetFrame";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { cn } from "@/lib/utils";
import { showPartAction } from "./actions";
import { DraftContext, type Drafts } from "./drafts";
import type { EditorProps } from "./editor";
import { PlaceEditor } from "./PlaceEditor";
import { CoverEditor, DressEditor, StoryEditor } from "./TextEditors";
import type { PageData } from "./types";
import { hasContent, otherRows, PART_TITLES, partStatus, PLACE_CHANGED } from "./view";

const TITLE = "La pagina del matrimonio";
const PREVIEW_HREF = "/anteprima/pagina?come=tutto";
const TRAIL = TRAILS["/invitati/pagina"];
const EDITOR_TITLES: Record<PagePart, string> = {
  cover: "La foto in alto",
  place: "Dov'è il luogo",
  story: "La nostra storia",
  dress: "Come vestirsi",
};

/** The database has no wedding page yet (release in progress). */
export function PageNotReady() {
  return (
    <div className="flex flex-col">
      <PageHeader title={TITLE} trail={TRAIL} help="/invitati/pagina" />
      <p className="bg-card shadow-card rounded-lg p-4 text-base lg:rounded-xl xl:p-5">
        La pagina del matrimonio non è ancora disponibile. Riprovate fra poco.
      </p>
    </div>
  );
}

export function PageLoadFailure() {
  const router = useRouter();
  return (
    <div className="flex flex-col">
      <PageHeader title={TITLE} trail={TRAIL} help="/invitati/pagina" />
      <ErrorState title="Non riesco a caricare la pagina" onRetry={() => router.refresh()} />
    </div>
  );
}

/**
 * Name and state, button, switch: one line from 360 px, the buttons in one column and the switches in
 * another ("Apri" rows leave the last one empty). Narrower, the button goes under the name.
 */
const ROW =
  "grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-2 py-3.5 min-[360px]:grid-cols-[minmax(0,1fr)_6rem_3rem] min-[480px]:grid-cols-[minmax(0,1fr)_7rem_3rem] min-[480px]:gap-x-4 [&+&]:border-border [&+&]:border-t";
const TEXT_CELL = "col-start-1 row-start-1 min-w-0";
const BUTTON_CELL =
  "col-start-1 row-start-2 w-24 min-[360px]:col-start-2 min-[360px]:row-start-1 min-[480px]:w-28";
const SWITCH_CELL =
  "col-start-2 row-start-1 flex h-11 items-center justify-end min-[360px]:col-start-3";

function RowText({ title, status, warn }: { title: string; status: string; warn?: boolean }) {
  return (
    <div className={TEXT_CELL}>
      <h2 className="font-body text-base leading-6 font-semibold">{title}</h2>
      <p
        className={cn(
          "text-sm [overflow-wrap:anywhere]",
          warn ? "text-warning font-semibold" : "text-muted-foreground",
        )}
      >
        {status}
      </p>
    </div>
  );
}

function PartSwitch({ data, part }: { data: PageData; part: PagePart }) {
  const visible = data.parts[part].visible;
  const [on, setOn] = useState(visible);
  const [busy, setBusy] = useState(false);
  const { run } = useWrites();
  // Fresh data wins (the partner's change, a part saved empty), but never over a write in progress.
  const [seen, setSeen] = useState(visible);
  if (seen !== visible && !busy) {
    setSeen(visible);
    setOn(visible);
  }
  const empty = !hasContent(data, part);

  async function change(next: boolean) {
    setBusy(true);
    setOn(next);
    const done = await run(`la parte «${PART_TITLES[part]}»`, () =>
      showPartAction({ part, visible: next }),
    );
    if (!done) setOn(!next);
    setBusy(false);
    if (done && !next) {
      toast(`«${PART_TITLES[part]}» spenta.`, {
        duration: UNDO_TOAST_MS,
        action: { label: "Annulla", onClick: () => void change(true) },
      });
    }
  }

  return (
    <Switch
      className="relative after:absolute after:-inset-2 after:content-['']"
      aria-label={`Mostra agli ospiti: ${PART_TITLES[part]}`}
      checked={on}
      disabled={empty && !on}
      onCheckedChange={(next) => (busy ? undefined : void change(next))}
    />
  );
}

export function PageScreen(data: PageData) {
  const router = useRouter();
  const wide = useSteadyWide();
  const { canWrite } = data;
  /** The part in the column (computer) or in the sheet (phone). */
  const [current, setCurrent] = useState<PagePart>("place");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pending, setPending] = useState(false);
  /** The forms opened in the column stay there, hidden, so nothing typed is lost. */
  const [opened, setOpened] = useState<PagePart[]>(["place"]);
  /** Bumped by "Annulla": the form starts again from what is saved. */
  const [rounds, setRounds] = useState<Partial<Record<PagePart, number>>>({});
  /** Forms of the column saved since the last thing typed in them: nothing there holds a read (REV-9). */
  const [savedForms, setSavedForms] = useState<ReadonlySet<PagePart>>(new Set());
  const markSaved = (part: PagePart, saved: boolean) =>
    setSavedForms((all) => {
      if (all.has(part) === saved) return all;
      const next = new Set(all);
      if (saved) next.add(part);
      else next.delete(part);
      return next;
    });
  /** Typed and not saved: kept when the column goes because the window became narrow. */
  const [drafts] = useState<Drafts>(() => new Map());

  function open(part: PagePart) {
    setCurrent(part);
    setOpened((all) => (all.includes(part) ? all : [...all, part]));
    if (!isWideNow()) setSheetOpen(true);
  }

  const reset = (part: PagePart) =>
    startTransition(() => {
      drafts.delete(part);
      router.refresh();
      setRounds((all) => ({ ...all, [part]: (all[part] ?? 0) + 1 }));
    });

  function editor(part: PagePart, frame: EditorProps) {
    const key = `${part}-${rounds[part] ?? 0}`;
    if (part === "place") return <PlaceEditor key={key} {...frame} data={data} />;
    if (part === "cover") {
      return (
        <CoverEditor
          key={key}
          {...frame}
          photo={data.photos.cover}
          canWrite={canWrite}
          visible={data.parts.cover.visible}
        />
      );
    }
    if (part === "story") {
      return (
        <StoryEditor
          key={key}
          {...frame}
          part={data.parts.story}
          photo={data.photos.story}
          canWrite={canWrite}
        />
      );
    }
    return <DressEditor key={key} {...frame} part={data.parts.dress} canWrite={canWrite} />;
  }

  const rowButton = (part: PagePart) => {
    const empty = !hasContent(data, part);
    const label = !canWrite
      ? "Vedi"
      : part === "cover"
        ? empty
          ? "Scegli"
          : "Cambia"
        : empty
          ? "Scrivi"
          : "Modifica";
    return (
      <Button
        type="button"
        variant="outline"
        className={cn(
          BUTTON_CELL,
          wide && current === part && "border-primary text-primary bg-primary/10",
        )}
        aria-current={wide && current === part ? "true" : undefined}
        aria-label={`${label}: ${PART_TITLES[part]}`}
        onClick={() => open(part)}
      >
        {label}
      </Button>
    );
  };

  return (
    <DraftContext value={drafts}>
      <div className="flex flex-col" data-testid="wedding-page" data-wide="">
        <PageHeader title={TITLE} trail={TRAIL} help="/invitati/pagina" />
        <p className="text-muted-foreground -mt-2 mb-4 text-base">
          Quello che trovano gli ospiti nel loro link.
        </p>
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="bg-card shadow-card min-w-0 rounded-lg px-3 py-1 min-[480px]:px-4 lg:rounded-xl xl:px-5">
              {PAGE_PARTS.map((part) => {
                const status = partStatus(data, part);
                return (
                  <div key={part} className={ROW} data-testid={`row-${part}`}>
                    <RowText
                      title={PART_TITLES[part]}
                      status={
                        canWrite
                          ? status
                          : `${data.parts[part].visible ? "Accesa" : "Spenta"} · ${status}`
                      }
                      warn={status === PLACE_CHANGED}
                    />
                    {rowButton(part)}
                    <div className={SWITCH_CELL}>
                      {canWrite ? <PartSwitch data={data} part={part} /> : null}
                    </div>
                  </div>
                );
              })}
              {otherRows(data).map((row) => (
                <div key={row.key} className={ROW} data-testid={`row-${row.key}`}>
                  <RowText title={row.title} status={row.status} />
                  <Button asChild variant="outline" className={BUTTON_CELL}>
                    <Link href={row.href} aria-label={`Apri: ${row.title}`}>
                      Apri
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
            <Button
              asChild
              variant="outline"
              className="w-full sm:w-auto sm:min-w-72 sm:self-start"
            >
              <Link href={PREVIEW_HREF}>Guardala come un ospite</Link>
            </Button>
          </div>

          <SideColumn
            labelledBy="page-editor-title"
            className="bg-card shadow-card rounded-xl lg:flex lg:flex-col lg:overflow-hidden"
          >
            <h2 id="page-editor-title" className="text-section px-6 pt-5 pb-3 font-semibold">
              {EDITOR_TITLES[current]}
            </h2>
            {wide
              ? opened.map((part) => (
                  <div
                    key={part}
                    className={part === current ? "flex min-h-0 flex-col" : "hidden"}
                    data-saved={savedForms.has(part) || undefined}
                    onInput={() => markSaved(part, false)}
                  >
                    {editor(part, {
                      onDone: () => {
                        drafts.delete(part);
                        markSaved(part, true);
                      },
                      onCancel: () => reset(part),
                      onPending: () => undefined,
                    })}
                  </div>
                ))
              : null}
          </SideColumn>
        </div>

        {!wide ? (
          <SheetFrame
            open={sheetOpen}
            onOpenChange={(open) => {
              if (!open) drafts.delete(current);
              setSheetOpen(open);
            }}
            title={EDITOR_TITLES[current]}
            pending={pending}
          >
            {editor(current, {
              onDone: () => {
                drafts.delete(current);
                setSheetOpen(false);
              },
              onCancel: () => {
                drafts.delete(current);
                setSheetOpen(false);
              },
              onPending: setPending,
            })}
          </SheetFrame>
        ) : null}
      </div>
    </DraftContext>
  );
}
