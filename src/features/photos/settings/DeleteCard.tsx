"use client";

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { plural } from "@/components/format";
import { useHydrated } from "@/components/use-hydrated";
import { OPTION_CARD } from "@/features/settings/card";
import { deleteFiles } from "./actions";
import { removeAll, type Page } from "./CollectionCards";
import { Field, WRAP } from "./parts";
import { useAct } from "./use-act";

export const DELETE_WORD = "ELIMINA";

/** "Elimina tutte le foto e i video" (BR18), and what is still waiting to leave the services. */
export function DeleteCard({ page }: { page: Page }) {
  const hydrated = useHydrated();
  const { pending, act, notice } = useAct();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [working, setWorking] = useState(false);

  async function remove() {
    setWorking(true);
    const after = await removeAll(setLeft);
    setWorking(false);
    setLeft(null);
    if (after === 0) toast.success("Eliminati.");
    else if (after === null) toast.error("Non è andata. Riproveremo anche noi ogni giorno.");
    else
      toast.error(
        `${plural(after, "file non è stato cancellato", "file non sono stati cancellati")}: riproveremo ogni giorno.`,
      );
  }

  const anything = page.files + page.trialFiles > 0;
  return (
    <section aria-labelledby="eliminare" className={OPTION_CARD}>
      <div>
        <h2 id="eliminare" className="font-semibold">
          Eliminare tutto
        </h2>
        <p className="text-muted-foreground text-sm">
          Toglie ogni foto e video, prove comprese, anche dallo spazio online. Prima{" "}
          {/* a full load: that page has its own policy (next.config) */}
          <a href="/invitati/foto/scarica" className="text-primary font-semibold underline">
            scaricate quelle che volete tenere
          </a>
          .
        </p>
      </div>
      {working ? (
        <p role="status" className="flex items-center gap-2 font-semibold">
          <Loader2 aria-hidden className="size-5 shrink-0 motion-safe:animate-spin" />
          {left === null ? "Sto cancellando…" : `Sto cancellando: ne restano ${left}.`}
        </p>
      ) : page.deleting > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="font-semibold">
            {plural(page.deleting, "file da eliminare", "file da eliminare")}: lo spazio non ha
            risposto. Riproviamo ogni giorno.
          </p>
          {page.canWrite ? (
            <Button
              type="button"
              variant="outline"
              className={`${WRAP} sm:self-start`}
              onClick={remove}
              disabled={!hydrated}
            >
              Riprova ora
            </Button>
          ) : null}
        </div>
      ) : null}
      {page.canWrite ? (
        <AlertDialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            setWord("");
          }}
        >
          <AlertDialogTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className={`${WRAP} text-destructive sm:self-start`}
              disabled={!hydrated || working || !anything}
            >
              <Trash2 aria-hidden />
              Elimina tutte le foto e i video
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Eliminare tutte le foto e i video?</AlertDialogTitle>
              <AlertDialogDescription>
                Sono {page.files + page.trialFiles}. Vengono cancellati anche dallo spazio online,
                non finiscono in nessun cestino e non si possono recuperare.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <form
              method="post"
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (word.trim().toUpperCase() !== DELETE_WORD) return;
                act(
                  "l'eliminazione",
                  () => deleteFiles(false),
                  () => void remove(),
                );
                setOpen(false);
              }}
            >
              <Field
                id="conferma"
                label={`Per confermare scrivete ${DELETE_WORD}`}
                value={word}
                onChange={setWord}
              />
              <AlertDialogFooter>
                <AlertDialogCancel type="button">Annulla</AlertDialogCancel>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={pending || word.trim().toUpperCase() !== DELETE_WORD}
                >
                  Elimina tutto
                </Button>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      ) : (
        <p className="text-muted-foreground text-sm">Potete solo guardare queste impostazioni.</p>
      )}
      {notice}
    </section>
  );
}
