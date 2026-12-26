"use client";

import {
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Image as ImageIcon,
  Play,
  Trash2,
  X,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { useState, type KeyboardEvent, type TouchEvent } from "react";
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
import type { OwnFile, RemoveResponse } from "../contract";
import { callCarico } from "./browser";

const dayTime = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "long",
  day: "numeric",
  month: "long",
});
const clock = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
});

/** "sabato 12 giugno, 21:42". */
const when = (at: string) => `${dayTime.format(new Date(at))}, ${clock.format(new Date(at))}`;

const what = (file: OwnFile) => (file.kind === "video" ? "video" : "foto");

function Tile({ file, onOpen }: { file: OwnFile; onOpen: () => void }) {
  const [broken, setBroken] = useState(false);
  const Placeholder = file.kind === "video" ? Film : ImageIcon;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${file.kind === "video" ? "Il tuo video" : "La tua foto"}, ${when(file.at)}`}
        className="bg-muted text-muted-foreground focus-visible:ring-ring relative block aspect-square w-full overflow-hidden rounded-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        {file.preview && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element -- our own route, already small
          <img
            src={file.preview}
            alt=""
            loading="lazy"
            onError={() => setBroken(true)}
            className="size-full object-cover"
          />
        ) : (
          <span className="flex size-full items-center justify-center">
            <Placeholder className="size-8" aria-hidden="true" />
          </span>
        )}
        {file.kind === "video" ? (
          <span className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-black/68 text-white">
            <Play className="size-3.5 fill-current" aria-hidden="true" />
          </span>
        ) : null}
      </button>
    </li>
  );
}

const round =
  "flex size-12 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none";
const action =
  "inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full px-5 font-semibold focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black focus-visible:outline-none";

/** "Le tue foto": the files of this phone, seen large and deleted for good (AC9). */
export function OwnFiles({
  token,
  name,
  files,
  onDeleted,
}: {
  token: string;
  name: string;
  files: OwnFile[];
  onDeleted: (id: string) => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [touch, setTouch] = useState<number | null>(null);

  const at = index === null ? null : Math.min(index, files.length - 1);
  const file = at === null || at < 0 ? null : files[at]!;
  const go = (step: number) => {
    if (at === null) return;
    setProblem(null);
    setIndex((at + step + files.length) % files.length);
  };
  const onKey = (event: KeyboardEvent) => {
    if (asking) return;
    if (event.key === "ArrowLeft") go(-1);
    if (event.key === "ArrowRight") go(1);
  };
  const onTouchEnd = (event: TouchEvent) => {
    const moved = event.changedTouches[0]!.clientX - (touch ?? event.changedTouches[0]!.clientX);
    if (Math.abs(moved) > 50) go(moved > 0 ? -1 : 1);
    setTouch(null);
  };

  async function remove(id: string) {
    setBusy(true);
    setProblem(null);
    const answer = await callCarico<RemoveResponse>({ op: "delete", token, id });
    setBusy(false);
    if (answer?.ok) {
      if (files.length <= 1) setIndex(null);
      onDeleted(id);
    } else {
      setProblem("Non ci riesco adesso: riprova tra poco.");
    }
  }

  const large = file?.large ?? file?.preview ?? null;

  return (
    <>
      <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6 lg:gap-2">
        {files.map((f, i) => (
          <Tile
            key={f.id}
            file={f}
            onOpen={() => {
              setProblem(null);
              setIndex(i);
            }}
          />
        ))}
      </ul>

      <Dialog.Root open={file !== null} onOpenChange={(open) => !open && setIndex(null)}>
        <Dialog.Portal>
          <Dialog.Content
            onKeyDown={onKey}
            className="fixed inset-0 z-50 flex flex-col bg-[#140b0e] text-white focus:outline-none"
          >
            <Dialog.Title className="sr-only">
              {file?.kind === "video" ? "Il tuo video" : "La tua foto"}
            </Dialog.Title>
            <Dialog.Description className="sr-only">{file ? when(file.at) : ""}</Dialog.Description>
            <div className="grid grid-cols-[3rem_1fr_3rem] items-center gap-3 p-3">
              <Dialog.Close className={round} aria-label="Chiudi">
                <X className="size-6" aria-hidden="true" />
              </Dialog.Close>
              <p className="text-center text-base tabular-nums">
                {at === null ? "" : `${at + 1} di ${files.length}`}
              </p>
              <span />
            </div>
            <div
              className="relative min-h-0 flex-1"
              onTouchStart={(event) => setTouch(event.touches[0]!.clientX)}
              onTouchEnd={onTouchEnd}
            >
              {large ? (
                // eslint-disable-next-line @next/next/no-img-element -- our own route
                <img key={large} src={large} alt="" className="size-full object-contain" />
              ) : (
                // px-16: clear of the two arrows
                <p className="flex size-full items-center justify-center px-16 text-center text-balance">
                  {file?.kind === "video"
                    ? "Il video è arrivato. Qui non si vede."
                    : "Non si vede su questo dispositivo, ma è arrivata."}
                </p>
              )}
              {files.length > 1 ? (
                <>
                  <button
                    type="button"
                    className={`${round} absolute top-1/2 left-3 -translate-y-1/2`}
                    onClick={() => go(-1)}
                    aria-label="Precedente"
                  >
                    <ChevronLeft className="size-6" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={`${round} absolute top-1/2 right-3 -translate-y-1/2`}
                    onClick={() => go(1)}
                    aria-label="Successiva"
                  >
                    <ChevronRight className="size-6" aria-hidden="true" />
                  </button>
                </>
              ) : null}
            </div>
            {file ? (
              <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-5 pt-4 pb-6">
                <div>
                  <p className="font-heading text-3xl leading-9 break-words">Tu · {name}</p>
                  <p className="text-base text-white/80 first-letter:uppercase">{when(file.at)}</p>
                  {file.kind === "video" && large ? (
                    <p className="text-base text-white/80">
                      Il video è arrivato: qui ne vedi un fermo immagine.
                    </p>
                  ) : null}
                  {problem ? (
                    <p role="alert" className="mt-1 text-base">
                      {problem}
                    </p>
                  ) : null}
                </div>
                <div className="flex gap-3">
                  {file.kind === "photo" && file.large ? (
                    <a
                      href={file.large}
                      download="foto.jpg"
                      className={`${action} bg-white text-[#231417]`}
                    >
                      <Download className="size-5" aria-hidden="true" />
                      Salva
                    </a>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setAsking(true)}
                    className={`${action} border border-white/60 disabled:opacity-50`}
                  >
                    <Trash2 className="size-5" aria-hidden="true" />
                    {busy ? "Elimino…" : "Elimina"}
                  </button>
                </div>
              </div>
            ) : null}

            <AlertDialog open={asking} onOpenChange={setAsking}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {file?.kind === "video" ? "Eliminare questo video?" : "Eliminare questa foto?"}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    Sparisce per tutti e non si può annullare. La copia sul tuo telefono resta.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Annulla</AlertDialogCancel>
                  <AlertDialogAction onClick={() => file && void remove(file.id)}>
                    Sì, elimina {file ? (what(file) === "video" ? "il video" : "la foto") : ""}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
