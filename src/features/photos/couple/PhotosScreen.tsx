"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";
import {
  CheckSquare,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  ImageOff,
  Trash2,
  Unplug,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Chip } from "@/components/Chip";
import { plural } from "@/components/format";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import { NoticeRow } from "@/components/NoticeRow";
import { SideColumn, isWideNow } from "@/components/SideColumn";
import { useHydrated } from "@/components/use-hydrated";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { SheetHeader, SheetTitle, Sheet } from "@/components/ui/sheet";
import { sizeText } from "@/domain/photos";
import { NativeSelect } from "@/features/decisions/form-bits";
import { ConfirmDialog } from "@/features/photos/settings/ConfirmDialog";
import { PanelContent } from "@/features/timeline/PanelContent";
import { cn } from "@/lib/utils";
import {
  blockUploader,
  deletePhotos,
  deleteTrialPhotos,
  hidePhotos,
  removeStep,
  renameUploader,
  showPhotos,
} from "./actions";
import { QrPanel, StatusCard, type Page } from "./Cards";
import type { PhotoItem } from "./data";
import { FileDetail } from "./FileDetail";
import { Picture, PILL, Tile } from "./Grid";
import {
  canHide,
  canShow,
  CARD,
  MAX_ITEMS,
  ofWhom,
  PAGE_SIZE,
  queryHref,
  type KindFilter,
  type PhotosQuery,
} from "./model";

const NONE: ReadonlySet<string> = new Set();
// at 320 px three words fit only without their icons
const SELECTION_BUTTON = "h-12 min-w-0 gap-1.5 px-2 max-[359px]:[&_svg]:hidden";
const HEADING = "foto-scelta-nome";

const fileCount = (n: number) => plural(n, "file", "file");

/** The photos of the guests: state and QR, filters, the files, one of them in full, selection (AC7, AC9). */
export function PhotosScreen({ page, query }: { page: Page; query: PhotosQuery }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [reading, startReading] = useTransition();
  const [chosen, setChosen] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(NONE);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(NONE);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const [acting, setActing] = useState(false);
  const focusNext = useRef<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const { items, total, counts, canWrite, moderation } = page;
  const hasAny = counts.photos + counts.videos + counts.trial + counts.deleting > 0;
  const current = items.find((i) => i.id === chosen) ?? items[0];
  const sheetItem = items.find((i) => i.id === opened);
  const picked = items.filter((i) => selected.has(i.id) && i.state !== "deleting");
  const pickedBytes = picked.reduce((sum, i) => sum + i.bytes, 0);
  // only the ones the command changes: "Mostra" on a file nobody hid would make it deaf to requests
  const hideable = picked.filter((i) => i.sight && canHide(i.sight)).map((i) => i.id);
  const showable = picked.filter((i) => i.sight && canShow(i.sight)).map((i) => i.id);
  const busy = acting || progress !== null || !hydrated;
  // They hold space (or are blocked) and have no file below to act on.
  const waiting = page.people.filter((p) => p.files === 0 && (p.sending > 0 || p.blocked));
  const personOf = (item: PhotoItem) => page.people.find((p) => p.id === item.uploaderId);

  const address = (next: Partial<PhotosQuery>) =>
    queryHref({ ...query, shown: PAGE_SIZE, ...next });
  const go = (next: Partial<PhotosQuery>) =>
    startReading(() => router.push(address(next), { scroll: false }));
  const filter = (next: Partial<PhotosQuery>) => {
    setSelected(NONE);
    go(next);
  };

  const hasMore = items.length < total && query.shown < MAX_ITEMS;
  // the same page, only longer: "Indietro" must leave it, not shorten it (REV-6)
  const more = () =>
    startReading(() =>
      router.replace(address({ shown: query.shown + PAGE_SIZE }), { scroll: false }),
    );
  const moreRef = useRef(more);
  useEffect(() => {
    moreRef.current = more;
  });
  useEffect(() => {
    const element = sentinel.current;
    if (!element || !hasMore || reading || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => entries[0]?.isIntersecting && moreRef.current(),
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, reading]);

  // after a deletion the focus goes to the file that took its place
  useEffect(() => {
    if (!focusNext.current || progress) return;
    document.getElementById(`foto-${focusNext.current}`)?.focus();
    focusNext.current = null;
  }, [items, progress]);

  /** Takes off the services what was just marked, saying how far it is. */
  async function remove(marked: number, ids: string[]) {
    let left = marked;
    setProgress({ done: 0, total: marked });
    for (;;) {
      const step = await attempt(() => removeStep(ids));
      if (step === "lost" || !step.ok) break;
      left = step.left;
      setProgress({ done: Math.max(0, marked - left), total: marked });
      if (left === 0 || step.removed === 0) break;
    }
    setProgress(null);
    setLeaving(NONE);
    if (left > 0) {
      toast(
        `${fileCount(left)} da eliminare: lo spazio non risponde, ci riproviamo da soli più tardi.`,
      );
    } else {
      toast.success(marked === 1 ? "Eliminato." : "Eliminati.");
    }
    router.refresh();
  }

  async function erase(
    run: () => Promise<Awaited<ReturnType<typeof deletePhotos>> & { ids?: string[] | undefined }>,
    ids: readonly string[],
  ) {
    const gone = new Set(ids);
    const at = items.findIndex((i) => gone.has(i.id));
    const after =
      items.slice(at + 1).find((i) => !gone.has(i.id)) ??
      items.slice(0, Math.max(0, at)).findLast((i) => !gone.has(i.id));
    setLeaving(gone);
    setProgress({ done: 0, total: Math.max(1, ids.length) });
    const marked = await attempt(run);
    if (marked === "lost" || !marked.ok) {
      setProgress(null);
      setLeaving(NONE);
      if (marked === "lost") {
        toast.error(lostMessage("l'eliminazione"));
        readAgain(() => router.refresh());
      } else {
        toast.error(marked.message);
      }
      return;
    }
    setSelected(NONE);
    setSelecting(false);
    setOpened(null);
    setChosen(after?.id ?? null);
    focusNext.current = after?.id ?? null;
    await remove(marked.count, marked.ids ?? [...ids]);
  }

  /** "Nascondi" or "Mostra", on one file or on the selection. Nothing is lost, so it asks nothing. */
  async function decide(what: "hide" | "show", ids: string[]) {
    // in "Da decidere" the answered files leave: the focus goes to the one after them
    const gone = new Set(ids);
    const at = items.findIndex((i) => gone.has(i.id));
    const after = items.slice(at + 1).find((i) => !gone.has(i.id));
    setActing(true);
    const result = await attempt(() => (what === "hide" ? hidePhotos(ids) : showPhotos(ids)));
    setActing(false);
    if (result === "lost") {
      toast.error(lostMessage("la modifica"));
      readAgain(() => router.refresh());
      return;
    }
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    const video = items[at]?.kind === "video";
    toast.success(
      what === "show"
        ? "Fatto: gli ospiti possono vedere di nuovo."
        : ids.length > 1
          ? "Nascosti agli ospiti."
          : video
            ? "Nascosto agli ospiti."
            : "Nascosta agli ospiti.",
    );
    stopSelecting();
    if (query.kind === "decide") {
      setOpened(null);
      setChosen(after?.id ?? null);
      focusNext.current = after?.id ?? null;
    }
    router.refresh();
  }

  async function rename(item: PhotoItem, name: string): Promise<string | null> {
    const result = await attempt(() => renameUploader(item.uploaderId, name));
    if (result === "lost") return lostMessage("la modifica al nome");
    if (!result.ok) return result.message;
    router.refresh();
    return null;
  }

  async function block(item: Pick<PhotoItem, "uploaderId" | "name">, on: boolean) {
    setActing(true);
    const result = await attempt(() => blockUploader(item.uploaderId, on));
    setActing(false);
    if (result === "lost") toast.error(lostMessage("la modifica"));
    else if (!result.ok) toast.error(result.message);
    else toast.success(on ? `${item.name} è bloccato.` : `${item.name} può caricare di nuovo.`);
    router.refresh();
  }

  function press(item: PhotoItem) {
    if (selecting) {
      const next = new Set(selected);
      if (!next.delete(item.id)) next.add(item.id);
      setSelected(next);
    } else if (isWideNow()) {
      setChosen(item.id);
    } else {
      setChosen(item.id);
      setOpened(item.id);
    }
  }

  const step = (by: 1 | -1) => {
    if (!current) return;
    const at = items.findIndex((i) => i.id === current.id);
    setChosen(items[(at + by + items.length) % items.length]!.id);
  };
  const onColumnKey = (event: KeyboardEvent) => {
    // only from the column itself: inside a dialog the arrows belong to its field
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.key === "ArrowLeft") step(-1);
    if (event.key === "ArrowRight") step(1);
  };

  const stopSelecting = () => {
    setSelecting(false);
    setSelected(NONE);
  };

  const detail = (item: PhotoItem, inColumn: boolean) => (
    <FileDetail
      item={item}
      person={personOf(item)}
      canWrite={canWrite}
      busy={busy}
      {...(inColumn ? { headingId: HEADING, onStep: step } : {})}
      onDelete={() => void erase(() => deletePhotos([item.id]), [item.id])}
      onHide={() => void decide("hide", [item.id])}
      onShow={() => void decide("show", [item.id])}
      onRename={(name) => rename(item, name)}
      onBlock={(on) => void block(item, on)}
    />
  );

  // "Nascondi", "Mostra", "Elimina" in equal columns; without release 2 only the last one
  const commands = (
    <div className={cn("grid w-full gap-2", moderation ? "grid-cols-3" : "grid-cols-1")}>
      {moderation ? (
        <>
          <Button
            type="button"
            variant="outline"
            className={SELECTION_BUTTON}
            disabled={busy || hideable.length === 0}
            onClick={() => void decide("hide", hideable)}
          >
            <EyeOff aria-hidden />
            Nascondi
          </Button>
          <Button
            type="button"
            variant="outline"
            className={SELECTION_BUTTON}
            disabled={busy || showable.length === 0}
            onClick={() => void decide("show", showable)}
          >
            <Eye aria-hidden />
            Mostra
          </Button>
        </>
      ) : null}
      <Button
        type="button"
        variant="destructive"
        className={SELECTION_BUTTON}
        disabled={busy || picked.length === 0}
        onClick={() => setAsking(true)}
      >
        <Trash2 aria-hidden />
        Elimina
      </Button>
    </div>
  );

  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] items-start gap-4",
        hasAny && "lg:grid-cols-[minmax(0,1fr)_320px] min-[80rem]:grid-cols-[minmax(0,1fr)_380px]",
      )}
    >
      <div className="@container flex min-w-0 flex-col gap-4">
        {/* Side by side only from the width where the QR has its buttons beside it: narrower, one card would be half empty. */}
        <div className="grid gap-4 @[47.5rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <StatusCard page={page} onQr={() => setQrOpen(true)} />
          <section
            aria-labelledby="foto-qr"
            className={cn(CARD, "hidden min-w-0 lg:block lg:!p-5")}
          >
            <h2 id="foto-qr" className="mb-3 font-semibold">
              Il QR degli ospiti
            </h2>
            <QrPanel page={page} />
          </section>
        </div>

        {page.left > 0 ? (
          <NoticeRow
            icon={<Unplug />}
            title={`${fileCount(page.left)} nello spazio scollegato`}
            detail="Si rivedono ricollegando lo stesso account."
            href="/altro/foto-ospiti"
          />
        ) : null}

        {counts.trial > 0 ? (
          <div className={cn(CARD, "flex flex-wrap items-center justify-between gap-3 !p-4")}>
            <p>
              <strong>{fileCount(counts.trial)} di prova</strong>: gli invitati non{" "}
              {counts.trial === 1 ? "lo vedono" : "li vedono"}.
            </p>
            {canWrite ? (
              <ConfirmDialog
                trigger={
                  <Button type="button" variant="outline" disabled={busy}>
                    Elimina le prove
                  </Button>
                }
                title="Eliminare le prove?"
                description="I file caricati con la prova vengono cancellati anche dallo spazio online. Non si può annullare."
                confirm="Elimina le prove"
                onConfirm={() =>
                  void erase(
                    deleteTrialPhotos,
                    items.filter((i) => i.trial).map((i) => i.id),
                  )
                }
              />
            ) : null}
          </div>
        ) : null}

        {waiting.length > 0 ? (
          <section aria-labelledby="foto-senza-file" className={cn(CARD, "!p-4")}>
            <h2 id="foto-senza-file" className="font-semibold">
              Senza file arrivati
            </h2>
            <ul className="mt-1">
              {waiting.map((p) => (
                <li key={p.id} className="flex min-h-11 flex-wrap items-center gap-x-3">
                  <span className="min-w-0 flex-1 break-words">
                    {p.name}
                    <span className="text-muted-foreground text-sm">
                      {p.blocked ? " · bloccato" : " · sta caricando"}
                    </span>
                  </span>
                  {canWrite ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      aria-label={`${p.blocked ? "Sblocca" : "Blocca"} ${p.name}`}
                      onClick={() => void block({ uploaderId: p.id, name: p.name }, !p.blocked)}
                    >
                      {p.blocked ? "Sblocca" : "Blocca"}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {progress ? (
          <div className={cn(CARD, "flex flex-col gap-2 !p-4")}>
            <p role="status" className="font-semibold tabular-nums">
              Elimino dallo spazio online: {progress.done} di {progress.total}
            </p>
            <progress
              aria-label="Eliminazione"
              max={progress.total}
              value={progress.done}
              className="bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary h-2 w-full appearance-none overflow-hidden rounded-full border-0"
            />
          </div>
        ) : null}

        {!hasAny ? (
          <div className={cn(CARD, "flex flex-col items-center gap-2 py-10 text-center")}>
            <ImageOff className="text-primary size-8" aria-hidden />
            <h2 className="text-section">Le foto appariranno qui.</h2>
            <p className="text-muted-foreground max-w-prose">
              Arrivano appena qualcuno le manda dal QR. Per provare prima del giorno c&apos;è “Fai
              una prova”.
            </p>
          </div>
        ) : (
          <>
            {selecting ? (
              <div
                className={cn(
                  CARD,
                  "flex min-h-[4.5rem] flex-wrap items-center gap-x-3 !px-3 !py-3",
                )}
                role="region"
                aria-label="Selezione"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Esci dalla selezione"
                  onClick={stopSelecting}
                >
                  <X aria-hidden />
                </Button>
                <p role="status" className="font-semibold tabular-nums">
                  {picked.length === 1 ? "1 scelto" : `${picked.length} scelti`}
                </p>
                <span className="text-muted-foreground text-sm tabular-nums max-[359px]:hidden">
                  {picked.length > 0 ? sizeText(pickedBytes) : ""}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  className="ml-auto px-3"
                  onClick={() => setSelected(new Set(items.map((i) => i.id)))}
                >
                  Scegli tutti
                </Button>
                <div className="w-full pt-2 max-lg:hidden">{commands}</div>
              </div>
            ) : (
              <div
                className="flex flex-wrap items-center gap-2 max-[359px]:gap-1"
                role="group"
                aria-label="Filtri"
              >
                {moderation && counts.decide > 0 ? (
                  // on its own row where the four filters would not fit beside it
                  <span className="flex w-full @[34rem]:w-auto">
                    <Chip
                      pressed={query.kind === "decide"}
                      onPressedChange={(on) => filter({ kind: on ? "decide" : "all" })}
                    >
                      <span className="tabular-nums">Da decidere ({counts.decide})</span>
                    </Chip>
                  </span>
                ) : null}
                {(
                  [
                    ["all", "Tutte"],
                    ["photo", "Foto"],
                    ["video", "Video"],
                  ] as [KindFilter, string][]
                ).map(([kind, label]) => (
                  <Chip
                    key={kind}
                    pressed={query.kind === kind}
                    onPressedChange={() => filter({ kind })}
                  >
                    {label}
                  </Chip>
                ))}
                {/* where the row is narrow: the filters, then the people with the commands at their right */}
                <span aria-hidden className="order-last -mb-2 w-full @[34rem]:hidden" />
                <span className="relative order-last min-w-0 flex-1 basis-40 @[34rem]:order-none @[46rem]:w-56 @[46rem]:flex-none">
                  <NativeSelect
                    aria-label="Persona"
                    value={query.person ?? ""}
                    disabled={!hydrated}
                    onChange={(event) => filter({ person: event.target.value || null })}
                    className="bg-surface appearance-none truncate pr-10"
                  >
                    <option value="">Tutte le persone</option>
                    {page.people
                      .filter((p) => p.files > 0)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </NativeSelect>
                  <ChevronDown
                    aria-hidden
                    className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2"
                  />
                </span>
                {canWrite ? (
                  // the two commands stay together at the end of the row
                  <span className="order-last ml-auto flex @[34rem]:order-none">
                    {counts.photos + counts.videos > 0 ? (
                      <Button
                        asChild
                        variant="ghost"
                        className="px-3 @max-[46rem]:size-11 @max-[46rem]:px-0"
                      >
                        {/* a full load: that page has its own policy (next.config) */}
                        <a href="/invitati/foto/scarica" title="Scarica tutto">
                          <Download aria-hidden />
                          <span className="@max-[46rem]:sr-only">Scarica tutto</span>
                        </a>
                      </Button>
                    ) : null}
                    {items.length > 0 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        title="Seleziona"
                        className="px-3 @max-[46rem]:size-11 @max-[46rem]:px-0"
                        disabled={busy}
                        onClick={() => setSelecting(true)}
                      >
                        <CheckSquare aria-hidden />
                        <span className="@max-[46rem]:sr-only">Seleziona</span>
                      </Button>
                    ) : null}
                  </span>
                ) : null}
              </div>
            )}

            {counts.retrying > 0 && !progress ? (
              <p className="text-muted-foreground text-sm">
                {fileCount(counts.retrying)} da eliminare: ci riproviamo da soli.
              </p>
            ) : null}

            {items.length === 0 ? (
              <p className={cn(CARD, "text-muted-foreground text-center")}>
                {query.kind === "decide" && counts.decide === 0
                  ? "Avete deciso tutto."
                  : "Nessun file con questi filtri."}
              </p>
            ) : (
              <ul
                aria-label="File ricevuti"
                aria-busy={reading}
                className="grid grid-cols-3 gap-1.5 @[25rem]:grid-cols-4 @[46rem]:grid-cols-5 @[64rem]:grid-cols-6"
              >
                {items.map((item) => (
                  <Tile
                    key={item.id}
                    item={item}
                    selecting={selecting}
                    selected={selected.has(item.id)}
                    current={current?.id === item.id}
                    leaving={leaving.has(item.id)}
                    onPress={() => press(item)}
                  />
                ))}
              </ul>
            )}
            {items.length < total && query.shown >= MAX_ITEMS ? (
              <p className="text-muted-foreground text-center text-sm">
                Qui se ne vedono al massimo {MAX_ITEMS}. Per trovare le altre scegliete una persona.
              </p>
            ) : null}
            {hasMore ? (
              <div ref={sentinel} className="flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  disabled={reading || !hydrated}
                  onClick={more}
                >
                  {reading ? "Un attimo…" : "Mostra altre"}
                </Button>
              </div>
            ) : null}
          </>
        )}
        {/* room for the bar of the phone, so the last row is not under it */}
        {selecting ? <div aria-hidden className="h-20 lg:hidden" /> : null}
      </div>

      {hasAny ? (
        <SideColumn
          {...(!selecting && current ? { labelledBy: HEADING } : {})}
          className={cn(CARD, "lg:!p-5", !current && !selecting && "lg:hidden")}
        >
          {selecting ? (
            <div className="flex flex-col gap-3">
              <div>
                <h2 className="font-heading text-2xl">
                  {picked.length === 0
                    ? "Nessun file scelto"
                    : picked.length === 1
                      ? "1 file scelto"
                      : `${picked.length} file scelti`}
                </h2>
                <p className="text-muted-foreground">
                  {picked.length === 0
                    ? "Toccate le foto per sceglierle."
                    : `${ofWhom(picked.map((i) => i.name))} · ${sizeText(pickedBytes)}`}
                </p>
              </div>
              {picked.length > 0 ? (
                <ul className="grid grid-cols-3 gap-2">
                  {picked.slice(0, 12).map((item) => (
                    <li
                      key={item.id}
                      className="bg-muted relative aspect-square overflow-hidden rounded-md"
                    >
                      <Picture item={item} src={item.thumb} />
                      <span
                        className={cn(
                          PILL,
                          "absolute bottom-1 left-1 block max-w-[calc(100%-0.5rem)] truncate",
                        )}
                      >
                        {item.name}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {picked.length > 12 ? (
                <p className="text-muted-foreground text-sm">e altri {picked.length - 12}</p>
              ) : null}
            </div>
          ) : current ? (
            // the arrows move between the files (design: "Accessibilità")
            <div onKeyDown={onColumnKey}>{detail(current, true)}</div>
          ) : null}
        </SideColumn>
      ) : null}

      {selecting ? (
        <div className="border-border glass-float fixed inset-x-3 bottom-[var(--bar-space)] z-30 rounded-lg border p-2 shadow-lg md:right-4 md:bottom-4 md:left-auto md:w-96 lg:hidden">
          {commands}
        </div>
      ) : null}

      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare {fileCount(picked.length)}?</AlertDialogTitle>
            <AlertDialogDescription>
              Spariscono anche dallo spazio online, non finiscono nel cestino.{" "}
              <strong>Non si può annullare.</strong>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const ids = picked.map((i) => i.id);
                void erase(() => deletePhotos(ids), ids);
              }}
            >
              Elimina {fileCount(picked.length)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Sheet open={sheetItem !== undefined} onOpenChange={(open) => !open && setOpened(null)}>
        <PanelContent aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle className="font-heading text-2xl break-words">{sheetItem?.name}</SheetTitle>
          </SheetHeader>
          {sheetItem ? detail(sheetItem, false) : null}
        </PanelContent>
      </Sheet>

      <Sheet open={qrOpen} onOpenChange={setQrOpen}>
        <PanelContent aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>Il QR degli ospiti</SheetTitle>
          </SheetHeader>
          <QrPanel page={page} stacked />
        </PanelContent>
      </Sheet>
    </div>
  );
}
