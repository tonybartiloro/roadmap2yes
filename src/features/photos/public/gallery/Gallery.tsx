"use client";

/**
 * "Le foto di tutti" (AC10, AC11, design "Uscita 2"): in days, "Tutte" or "Le mie", read on while scrolling.
 * The server is given by the page; the page also keeps the state boxes and the floating "Aggiungi foto".
 */
import { Pause, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { GALLERY_TEXT, byDay, countText } from "@/domain/photos/gallery";
import type { GalleryFile, PlayResponse, ReportResponse } from "../../contract";
import { Tile, tileId } from "./Tile";
import { useBackToClose } from "./use-back-to-close";
import { useGallery, type CallGalleria } from "./use-gallery";
import { Viewer } from "./Viewer";
import { FAILED, deleteWords, reportWords } from "./words";

export type { CallGalleria };

const GRID = "grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6 lg:gap-2";

function Message({ children }: { children: ReactNode }) {
  return (
    <div className="bg-card shadow-card flex flex-col items-center gap-3 rounded-xl px-5 py-6 text-center text-balance">
      {children}
    </div>
  );
}

export type GalleryProps = {
  token: string;
  /** `POST /foto/dati/galleria`; null = no answer. */
  call: CallGalleria;
  /** Deletes one's own file for good (`carico` `delete`); false = it did not go. */
  remove: (id: string) => Promise<boolean>;
  /** The collection is closed: an empty gallery will stay empty. */
  closed?: boolean;
  /** Change it to read the list again, e.g. when the uploads are done. */
  reloadKey?: unknown;
  /** The gallery is not shown any more (or the link does not work): ask for the page again. */
  onGone?: () => void;
  /** Said under "Le mie". */
  mineNote?: ReactNode;
};

export function Gallery({
  token,
  call,
  remove,
  closed = false,
  reloadKey,
  onGone,
  mineNote,
}: GalleryProps) {
  const [mine, setMine] = useState(false);
  const gallery = useGallery({ token, call, mine, reloadKey, onGone });
  const { files, next, photos, videos, phase, failed, busy, more, read, retry, drop } = gallery;
  const [open, setOpen] = useState<{ id: string; index: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const back = useRef<{ id: string; index: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  // By id, so that a new read does not change what is looked at; a file gone leaves its place to the next.
  const found = open ? files.findIndex((f) => f.id === open.id) : -1;
  const index = found >= 0 ? found : Math.min(open?.index ?? 0, files.length - 1);
  const file = open ? (files[index] ?? null) : null;
  const total = Math.max(photos + videos, files.length);
  useEffect(() => {
    back.current = file ? { id: file.id, index } : back.current;
  }, [file, index]);
  useBackToClose(file !== null, () => setOpen(null));

  // The viewer reads on before reaching the last one.
  const nearEnd = open !== null && index >= files.length - 4;
  useEffect(() => {
    if (nearEnd && !failed) void more();
  }, [nearEnd, failed, more, files.length]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || !next || failed || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void more();
      },
      { rootMargin: "800px" },
    );
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [next, failed, more]);

  /** Said in the viewer while it is open, as a message otherwise. */
  const say = useCallback((text: string, stillOpen: boolean) => {
    if (stillOpen) setNotice(text || null);
    else if (text) toast(text);
  }, []);

  /** The file leaves the list and the viewer goes to the next, or closes with the last. */
  function gone(id: string, text: string) {
    const left = files.filter((f) => f.id !== id);
    drop(id);
    const at = files.findIndex((f) => f.id === id);
    const following = left[Math.min(at, left.length - 1)];
    setOpen(following ? { id: following.id, index: Math.min(at, left.length - 1) } : null);
    say(text, Boolean(following));
  }

  async function report(target: GalleryFile) {
    setRemoving(true);
    setNotice(null);
    const answer = await call<ReportResponse>({ op: "report", token, id: target.id });
    setRemoving(false);
    const words = reportWords(target.kind);
    if (answer?.ok) {
      if (answer.hidden) return gone(target.id, words.hidden);
      // It stays for everybody: on to the next, and the couple decides.
      const at = files.findIndex((f) => f.id === target.id);
      const following = files[at + 1];
      if (following) setOpen({ id: following.id, index: at + 1 });
      say(words.couple, true);
    } else if (answer?.reason === "gone") {
      gone(target.id, words.hidden);
    } else if (answer && ["off", "link", "paused"].includes(answer.reason)) {
      setOpen(null);
      void read();
    } else {
      setNotice(FAILED);
    }
  }

  async function erase(target: GalleryFile) {
    setRemoving(true);
    setNotice(null);
    const done = await remove(target.id).catch(() => false);
    setRemoving(false);
    if (done) gone(target.id, deleteWords(target.kind).done);
    else setNotice(FAILED);
  }

  /** Back to the square of the file that was looked at (or of the one that took its place). */
  function focusGrid() {
    const last = back.current;
    const target = last
      ? (files.find((f) => f.id === last.id) ?? files[Math.min(last.index, files.length - 1)])
      : null;
    const node = target ? document.getElementById(tileId(target.id)) : null;
    (node ?? heading.current)?.focus();
  }

  if (phase === "off") return null;
  const count = countText(photos, videos);

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby="galleria">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* "Aggiorna" keeps its place: at the right edge on a phone, after the count on a computer. */}
        <div className="flex items-start gap-2">
          <div className="flex min-h-11 min-w-0 flex-1 flex-wrap content-center items-baseline gap-x-3 lg:flex-none">
            <h2
              id="galleria"
              ref={heading}
              tabIndex={-1}
              className="font-heading text-[28px] leading-8 focus:outline-none"
            >
              Le foto di tutti
            </h2>
            {phase === "ready" && count ? (
              <p className="text-muted-foreground text-base tabular-nums">{count}</p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void read()}
            aria-label="Aggiorna"
            className="flex-none max-lg:-mr-2.5"
          >
            <RotateCw aria-hidden="true" />
          </Button>
        </div>
        {phase === "paused" ? null : (
          <Segmented
            label="Quali foto"
            value={mine ? "mine" : "all"}
            onChange={(value) => {
              setNotice(null);
              setMine(value === "mine");
            }}
            options={[
              { value: "all", label: "Tutte" },
              { value: "mine", label: "Le mie" },
            ]}
            className="w-full sm:w-72 lg:shrink-0"
          />
        )}
      </div>

      {phase === "loading" ? (
        <div role="status">
          <span className="sr-only">Carico le foto…</span>
          <ul aria-hidden="true" className={GRID}>
            {Array.from({ length: 12 }, (_, i) => (
              <li
                key={i}
                className="bg-muted aspect-square animate-pulse rounded-md motion-reduce:animate-none"
              />
            ))}
          </ul>
        </div>
      ) : phase === "paused" ? (
        <div className="bg-gold-soft flex gap-3 rounded-xl px-4 py-3.5">
          <Pause className="text-gold-text mt-1 size-5 flex-none" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">{GALLERY_TEXT.pausedTitle}</p>
            <p className="text-base">{GALLERY_TEXT.paused}</p>
          </div>
        </div>
      ) : phase === "ready" && files.length === 0 && !next ? (
        <Message>
          <p>
            {mine ? GALLERY_TEXT.emptyMine : closed ? GALLERY_TEXT.emptyClosed : GALLERY_TEXT.empty}
          </p>
        </Message>
      ) : (
        byDay(files).map((day) => (
          <div key={day.day}>
            <h3 className="glass-float sticky top-2 z-10 my-2 w-fit max-w-full rounded-full px-4 py-1.5">
              {/* a span: every h3 is in the body face, the day is in the heading one */}
              <span className="font-heading text-2xl leading-7 font-semibold">{day.title}</span>
            </h3>
            <ul className={GRID}>
              {day.files.map((f) => (
                <Tile
                  key={f.id}
                  file={f}
                  onOpen={() => {
                    setNotice(null);
                    const at = files.indexOf(f);
                    setOpen({ id: f.id, index: at });
                  }}
                />
              ))}
            </ul>
          </div>
        ))
      )}

      {phase === "error" || failed ? (
        <Message>
          <p role="alert">{GALLERY_TEXT.offline}</p>
          <Button type="button" variant="outline" size="lg" onClick={retry}>
            Riprova
          </Button>
        </Message>
      ) : phase === "ready" && next ? (
        <>
          <div ref={sentinel} aria-hidden="true" />
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={busy}
            onClick={() => void more()}
            className="self-center max-sm:self-stretch"
          >
            Mostra altre
          </Button>
        </>
      ) : null}

      {mine && phase === "ready" && mineNote ? (
        <p className="text-muted-foreground text-base">{mineNote}</p>
      ) : null}

      <Viewer
        file={file}
        index={index}
        total={total}
        next={open ? (files[index + 1] ?? null) : null}
        busy={removing}
        notice={notice}
        onStep={(by) => {
          const to = files[index + by];
          if (!to) return;
          setNotice(null);
          setOpen({ id: to.id, index: index + by });
        }}
        onClose={() => setOpen(null)}
        onClosed={focusGrid}
        play={(id) => call<PlayResponse>({ op: "play", token, id })}
        onRefused={(id, reason) => {
          if (reason === "gone") return gone(id, "");
          setOpen(null);
          void read();
        }}
        onReport={(target) => void report(target)}
        onDelete={(target) => void erase(target)}
      />
    </section>
  );
}
