"use client";

import { useEffect, useState } from "react";
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Pencil,
  Play,
  Trash2,
  Undo2,
} from "lucide-react";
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
import { attempt } from "@/components/lost-write";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sizeText } from "@/domain/photos";
import { checkOriginal } from "./actions";
import type { PhotoItem, Person } from "./data";
import { canShow, showWord, sightText } from "./model";
import { Picture, when } from "./Grid";

const ROUND =
  "border-input bg-card focus-visible:ring-ring inline-flex size-11 shrink-0 items-center justify-center rounded-full border focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40";
const LINK_BUTTON =
  "text-primary focus-visible:ring-ring inline-flex min-h-11 min-w-0 items-center gap-2 rounded-md font-semibold focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50";
// two equal columns, 48 px each: icon and words on one row also in the narrow column
const PILL_BUTTON = "h-12 w-full min-w-0 gap-1.5 px-2";

/** One file: large, who and when, download, delete, and what can be done about who sent it (AC7, AC9). */
export function FileDetail({
  item,
  person,
  canWrite,
  busy,
  headingId,
  onStep,
  onDelete,
  onHide,
  onShow,
  onRename,
  onBlock,
}: {
  item: PhotoItem;
  person: Person | undefined;
  canWrite: boolean;
  busy: boolean;
  /** In the column: the heading with the name. In the sheet the title is the sheet's. */
  headingId?: string;
  onStep?: (step: 1 | -1) => void;
  onDelete: () => void;
  onHide: () => void;
  onShow: () => void;
  onRename: (name: string) => Promise<string | null>;
  onBlock: (on: boolean) => void;
}) {
  const [asking, setAsking] = useState<"delete" | "block" | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const video = item.kind === "video";
  const the = video ? "il video" : "la foto";
  const going = item.state === "deleting";
  const sight = going ? null : item.sight;
  const says = sight ? sightText(sight, video) : null;
  // something to answer: the answer comes first, over download and open
  const answering = canWrite && sight !== null && canShow(sight);
  const [gone, setGone] = useState<string | null>(null);
  const missing = gone === item.id;

  // BR17: asked when the file is looked at large
  useEffect(() => {
    if (going || item.unreachable) return;
    let over = false;
    void attempt(() => checkOriginal(item.id)).then((answer) => {
      if (!over && answer !== "lost" && answer?.missing) setGone(item.id);
    });
    return () => {
      over = true;
    };
  }, [item.id, going, item.unreachable]);

  async function rename() {
    setSaving(true);
    const said = await onRename(name);
    setSaving(false);
    setProblem(said);
    if (!said) setRenaming(false);
  }

  // alone on its row (no "Nascondi" beside it) it takes the whole width
  const erase = (
    <Button
      type="button"
      variant="outline"
      className={`${PILL_BUTTON} text-destructive ${answering || sight === "visible" ? "" : "col-span-2"}`}
      disabled={busy}
      onClick={() => setAsking("delete")}
    >
      <Trash2 aria-hidden />
      Elimina
    </Button>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="bg-muted relative aspect-square w-full overflow-hidden rounded-lg">
        {missing ? (
          <p className="text-muted-foreground grid size-full place-items-center p-4 text-center">
            Non c&apos;è più
          </p>
        ) : (
          <Picture key={item.id} item={item} src={item.large} fit="contain" words />
        )}
        {video && !going && !missing ? (
          <a
            href={item.open}
            target="_blank"
            rel="noreferrer"
            aria-label="Guarda il video"
            className="focus-visible:ring-ring absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/68 text-white focus-visible:ring-2 focus-visible:outline-none"
          >
            <Play className="size-7 fill-current" aria-hidden />
          </a>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        {headingId ? (
          <h2 id={headingId} className="font-heading min-w-0 flex-1 text-2xl break-words">
            {item.name}
          </h2>
        ) : (
          <span className="flex-1" />
        )}
        {onStep ? (
          <>
            <button
              type="button"
              className={ROUND}
              aria-label="File precedente"
              onClick={() => onStep(-1)}
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              className={ROUND}
              aria-label="File successivo"
              onClick={() => onStep(1)}
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </>
        ) : null}
      </div>
      <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-1 lg:max-[80rem]:grid-cols-[auto_minmax(0,1fr)] lg:max-[80rem]:gap-x-3">
        <dt className="text-muted-foreground">Arrivata</dt>
        <dd className="tabular-nums">{when(item.at)}</dd>
        <dt className="text-muted-foreground">Da dove</dt>
        <dd>{item.trial ? "dalla prova" : person?.from === "link" ? "dal link" : "dal QR"}</dd>
        <dt className="text-muted-foreground">Peso</dt>
        <dd className="tabular-nums">{sizeText(item.bytes)}</dd>
      </dl>
      {going ? (
        <p className="font-semibold">Da eliminare: ci riproviamo da soli.</p>
      ) : missing ? (
        <div className="flex flex-col items-start gap-2">
          <p>Il file non è più nello spazio online: qualcuno l&apos;ha tolto da lì.</p>
          {canWrite ? (
            <Button
              type="button"
              variant="outline"
              className="text-destructive"
              disabled={busy}
              onClick={() => setAsking("delete")}
            >
              <Trash2 aria-hidden />
              Togli dall&apos;elenco
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {says ? <p className="bg-muted rounded-md px-3 py-2 font-semibold">{says}</p> : null}
          <div className="grid grid-cols-2 gap-2">
            {answering ? (
              <>
                <Button type="button" className={PILL_BUTTON} disabled={busy} onClick={onShow}>
                  {sight === "asked" || sight === "again" ? (
                    <Check aria-hidden />
                  ) : (
                    <Eye aria-hidden />
                  )}
                  {showWord(sight, video)}
                </Button>
                {erase}
              </>
            ) : null}
            <Button asChild variant={answering ? "outline" : "default"} className={PILL_BUTTON}>
              <a href={item.download} download>
                <Download aria-hidden />
                Scarica
              </a>
            </Button>
            <Button asChild variant="outline" className={PILL_BUTTON}>
              <a href={item.open} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden />
                Apri
              </a>
            </Button>
            {canWrite && !answering ? (
              <>
                {sight === "visible" ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={PILL_BUTTON}
                    disabled={busy}
                    onClick={onHide}
                  >
                    <EyeOff aria-hidden />
                    Nascondi
                  </Button>
                ) : null}
                {erase}
              </>
            ) : null}
          </div>
        </div>
      )}
      {person?.blocked ? (
        <p className="font-semibold">
          {person.name} è bloccato: da quel telefono non si può più caricare.
        </p>
      ) : null}
      {/* the narrow column of 1024-1279 px has one command per row, on the same left edge */}
      {canWrite && person ? (
        <div className="border-border flex flex-wrap items-center justify-between gap-x-4 border-t pt-2 lg:max-[80rem]:flex-col lg:max-[80rem]:items-start">
          {person.from === "qr" ? (
            <button
              type="button"
              className={LINK_BUTTON}
              disabled={busy}
              onClick={() => {
                setName(person.typed);
                setProblem(null);
                setRenaming(true);
              }}
            >
              <Pencil className="size-5 shrink-0" aria-hidden />
              Correggi il nome
            </button>
          ) : null}
          <button
            type="button"
            className={`${LINK_BUTTON} ml-auto lg:max-[80rem]:ml-0`}
            disabled={busy}
            onClick={() => (person.blocked ? onBlock(false) : setAsking("block"))}
          >
            {person.blocked ? (
              <Undo2 className="size-5 shrink-0" aria-hidden />
            ) : (
              <Ban className="size-5 shrink-0" aria-hidden />
            )}
            <span className="truncate">
              {person.blocked ? "Sblocca" : "Blocca"} {person.name}
            </span>
          </button>
        </div>
      ) : null}

      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {asking === "block"
                ? `Bloccare ${item.name}?`
                : missing
                  ? "Togliere dall'elenco?"
                  : video
                    ? "Eliminare questo video?"
                    : "Eliminare questa foto?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {asking === "block"
                ? "Le sue foto non si vedranno più tra gli invitati e da quel telefono non si potrà più caricare. Potete sbloccare quando volete."
                : missing
                  ? "La riga sparisce da qui. Non si può annullare."
                  : "Sparisce anche dallo spazio online, non finisce nel cestino. Non si può annullare."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={() => (asking === "block" ? onBlock(true) : onDelete())}>
              {asking === "block"
                ? `Blocca ${item.name}`
                : missing
                  ? "Togli dall'elenco"
                  : `Elimina ${the}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Correggi il nome</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void rename();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="foto-nome">Nome di chi ha caricato</Label>
              <Input
                id="foto-nome"
                value={name}
                maxLength={60}
                autoComplete="off"
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? "foto-nome-errore" : undefined}
                onChange={(event) => setName(event.target.value)}
              />
              {problem ? (
                <p id="foto-nome-errore" role="alert" className="text-destructive text-sm">
                  {problem}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenaming(false)}>
                Annulla
              </Button>
              <Button type="submit" disabled={saving}>
                Salva il nome
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
