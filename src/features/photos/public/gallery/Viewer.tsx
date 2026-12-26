"use client";

/** One photo or video, full screen: arrows, Esc and swipe; the focus stays here until it is closed. */
import { ChevronLeft, ChevronRight, Download, EyeOff, Trash2, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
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
import { whenText } from "@/domain/photos/gallery";
import { cn } from "@/lib/utils";
import type { GalleryFile, PlayResponse } from "../../contract";
import { Picture, Video } from "./Stage";
import { deleteWords, fileLabel, reportWords, stateLine } from "./words";

const ROUND =
  "flex size-12 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none aria-disabled:opacity-30";
// Side by side and as tall as each other. Icon and words on one row: on a narrow phone, where both would not
// fit, the words alone (they may wrap with larger text).
const ACTION =
  "inline-flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-1 text-center text-[0.9375rem] leading-5 font-semibold focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black focus-visible:outline-none disabled:opacity-50 sm:gap-2 sm:px-5 sm:text-base max-[389px]:[&_svg]:hidden [&_svg]:size-[1.125rem] [&_svg]:shrink-0 sm:[&_svg]:size-5";

export function Viewer({
  file,
  index,
  total,
  next,
  busy,
  notice,
  onStep,
  onClose,
  onClosed,
  play,
  onRefused,
  onReport,
  onDelete,
}: {
  file: GalleryFile | null;
  index: number;
  /** Of the whole list, not only of what has been read. */
  total: number;
  /** Already loaded while this one is looked at. */
  next: GalleryFile | null;
  busy: boolean;
  /** What has just happened, shown and read aloud. */
  notice: string | null;
  onStep: (step: 1 | -1) => void;
  onClose: () => void;
  /** After the viewer is gone: the focus goes back to the grid. */
  onClosed: () => void;
  play: (id: string) => Promise<PlayResponse | null>;
  onRefused: (id: string, reason: "gone" | "off" | "link" | "paused") => void;
  onReport: (file: GalleryFile) => void;
  onDelete: (file: GalleryFile) => void;
}) {
  const [asking, setAsking] = useState<"report" | "delete" | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const asker = useRef<HTMLButtonElement>(null);
  const confirmed = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  // Closed from outside (the Back button): a question left open goes with it.
  if (!file && asking) setAsking(null);
  const first = index <= 0;
  const last = index >= total - 1;

  const ahead = next?.kind === "photo" ? next.large : null;
  useEffect(() => {
    if (ahead) new Image().src = ahead;
  }, [ahead]);

  const step = (by: 1 | -1) => {
    if (by < 0 ? first : last) return;
    onStep(by);
  };
  const onKey = (event: KeyboardEvent) => {
    // In a player the arrows move in the video.
    if (asking || (event.target as HTMLElement).tagName === "VIDEO") return;
    if (event.key === "ArrowLeft") step(-1);
    if (event.key === "ArrowRight") step(1);
  };
  const onTouchStart = (event: TouchEvent) => {
    const one = event.touches.length === 1 && (event.target as HTMLElement).tagName !== "VIDEO";
    // Two fingers are a zoom, not a swipe.
    touch.current = one ? { x: event.touches[0]!.clientX, y: event.touches[0]!.clientY } : null;
  };
  const onTouchEnd = (event: TouchEvent) => {
    const from = touch.current;
    touch.current = null;
    if (!from) return;
    const x = event.changedTouches[0]!.clientX - from.x;
    const y = event.changedTouches[0]!.clientY - from.y;
    if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y)) step(x > 0 ? -1 : 1);
  };

  const video = file?.kind === "video";
  const report = reportWords(file?.kind ?? "photo");
  const remove = deleteWords(file?.kind ?? "photo");
  const line = file ? stateLine(file) : null;
  const save = file && !video ? file.large : null;

  return (
    <Dialog.Root open={file !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          ref={content}
          onKeyDown={onKey}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            content.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onClosed();
          }}
          className="fixed inset-0 z-50 flex flex-col bg-[#140b0e] text-lg text-white focus:outline-none"
        >
          <Dialog.Title className="sr-only">{file ? fileLabel(file) : ""}</Dialog.Title>
          <Dialog.Description className="sr-only">
            {file ? whenText(file.at) : ""}
          </Dialog.Description>
          <div className="grid grid-cols-[3rem_1fr_3rem] items-center gap-3 p-3">
            <Dialog.Close className={ROUND} aria-label="Chiudi">
              <X className="size-6" aria-hidden="true" />
            </Dialog.Close>
            <p className="text-center text-base tabular-nums" aria-live="polite">
              {index + 1} di {total}
            </p>
          </div>
          <div
            className="relative min-h-0 flex-1"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            {file ? (
              video ? (
                <Video
                  key={file.id}
                  file={file}
                  play={() => play(file.id)}
                  onRefused={(reason) => onRefused(file.id, reason)}
                />
              ) : (
                <Picture key={`${file.id} ${file.large}`} file={file} />
              )
            ) : null}
            {total > 1 ? (
              <>
                <button
                  type="button"
                  className={cn(ROUND, "absolute top-1/2 left-3 -translate-y-1/2")}
                  onClick={() => step(-1)}
                  aria-disabled={first}
                  aria-label="Precedente"
                >
                  <ChevronLeft className="size-6" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={cn(ROUND, "absolute top-1/2 right-3 -translate-y-1/2")}
                  onClick={() => step(1)}
                  aria-disabled={last}
                  aria-label="Successiva"
                >
                  <ChevronRight className="size-6" aria-hidden="true" />
                </button>
              </>
            ) : null}
            <p
              role="status"
              className="pointer-events-none absolute inset-x-3 bottom-2 text-center"
            >
              {notice ? (
                <span className="inline-block rounded-xl bg-white px-4 py-2 text-base font-semibold text-balance text-[#231417]">
                  {notice}
                </span>
              ) : null}
            </p>
          </div>
          {file ? (
            <div className="mx-auto flex w-full max-w-xl flex-col gap-3 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:max-w-[1152px] lg:flex-row lg:items-center lg:justify-between lg:gap-8">
              <div className="min-w-0">
                <p className="font-heading text-3xl leading-9 break-words">
                  {file.mine ? "Tu" : file.name}
                </p>
                <p className="text-base text-white/80">{whenText(file.at)}</p>
                {line ? <p className="text-base text-white/80">{line}</p> : null}
              </div>
              <div
                className={cn(
                  "grid shrink-0 gap-3 lg:auto-cols-[14rem] lg:grid-flow-col lg:grid-cols-none",
                  save || (file.mine && !video) ? "grid-cols-2" : "grid-cols-1",
                )}
              >
                {save ? (
                  <a
                    href={save}
                    download="foto.jpg"
                    className={cn(ACTION, "bg-white text-[#231417]")}
                  >
                    <Download aria-hidden="true" />
                    Salva
                  </a>
                ) : null}
                <button
                  ref={asker}
                  type="button"
                  disabled={busy}
                  onClick={() => setAsking(file.mine ? "delete" : "report")}
                  className={cn(ACTION, "border border-white/60")}
                >
                  {file.mine ? <Trash2 aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                  {file.mine ? (busy ? "Elimino…" : "Elimina") : report.ask}
                </button>
              </div>
            </div>
          ) : null}

          <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
            <AlertDialogContent
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                // After the yes the next file is shown: the focus stays on the viewer, not on its button.
                (confirmed.current ? content.current : asker.current)?.focus();
                confirmed.current = false;
              }}
            >
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {asking === "delete" ? remove.title : report.title}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {asking === "delete"
                    ? "Sparisce per tutti e non si può annullare. La copia sul tuo telefono resta."
                    : report.text}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="sm:grid sm:grid-cols-2">
                <AlertDialogCancel className="h-auto min-h-12 whitespace-normal">
                  Annulla
                </AlertDialogCancel>
                <AlertDialogAction
                  className="h-auto min-h-12 text-center whitespace-normal"
                  onClick={() => {
                    if (!file) return;
                    confirmed.current = true;
                    (asking === "delete" ? onDelete : onReport)(file);
                  }}
                >
                  {asking === "delete" ? remove.confirm : report.confirm}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
