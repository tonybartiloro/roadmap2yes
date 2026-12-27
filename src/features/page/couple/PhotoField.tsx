"use client";

import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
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
import type { ImageSlot } from "@/domain/page/contract";
import { preparePhoto, type ReadyPhoto } from "./photo";
import type { PhotoView } from "./types";

/**
 * How the guests' page cuts each photo (centred), on a phone and on a computer. The columns are as
 * wide as their shape, so the two previews are equally tall.
 */
const CROPS: Record<ImageSlot, { columns: string; shapes: [string, string][] }> = {
  cover: {
    columns: "grid-cols-[115fr_280fr]",
    shapes: [
      ["Sul telefono", "aspect-[115/100]"],
      ["Sul computer", "aspect-[280/100]"],
    ],
  },
  story: {
    columns: "grid-cols-[2fr_1fr]",
    shapes: [
      ["Sul telefono", "aspect-[2/1]"],
      ["Sul computer", "aspect-square"],
    ],
  },
};

export const photoSrc = (slot: ImageSlot, photo: PhotoView) =>
  `/api/pagina/immagine/${slot}-small-${photo.stamp}`;

export function PhotoField({
  slot,
  saved,
  picked,
  canWrite,
  busy,
  onPick,
  onRemove,
}: {
  slot: ImageSlot;
  saved: PhotoView | null;
  /** Chosen now, not saved yet. */
  picked: ReadyPhoto | null;
  canWrite: boolean;
  busy: boolean;
  onPick: (photo: ReadyPhoto) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const src = picked?.url ?? (saved ? photoSrc(slot, saved) : null);
  const { columns, shapes } = CROPS[slot];

  async function read(file: File | undefined) {
    if (!file) return;
    setError(null);
    setReading(true);
    const ready = await preparePhoto(file);
    setReading(false);
    if (ready) onPick(ready);
    else setError("Non riesco a leggere questa foto. Usate un JPEG o un PNG.");
  }

  return (
    <div className="flex flex-col gap-2.5" data-testid={`photo-${slot}`}>
      {src ? (
        <div className={`grid gap-3 ${columns}`}>
          {shapes.map(([label, shape]) => (
            <figure key={label} className="flex min-w-0 flex-col gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`Come si vede ${label.toLowerCase()}`}
                className={`bg-muted w-full rounded-md object-cover ${shape}`}
              />
              <figcaption className="text-muted-foreground text-sm">{label}</figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <p className="border-input text-muted-foreground rounded-md border border-dashed px-4 py-6 text-center">
          Nessuna foto
        </p>
      )}
      {canWrite ? (
        <>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-testid={`file-${slot}`}
            onChange={(event) => {
              void read(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy || reading}
              onClick={() => input.current?.click()}
            >
              <ImagePlus aria-hidden />
              {reading ? "Preparo la foto…" : src ? "Cambia foto" : "Scegli una foto"}
            </Button>
            {saved && !picked ? (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive"
                disabled={busy || reading}
                onClick={() => setAsking(true)}
              >
                Togli la foto
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-base">
          {error}
        </p>
      ) : null}
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Togliere la foto?</AlertDialogTitle>
            <AlertDialogDescription>
              Sparisce dalla pagina degli ospiti e non si può recuperare.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setAsking(false);
                onRemove();
              }}
            >
              Togli
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
