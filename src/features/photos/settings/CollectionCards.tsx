"use client";

import { useState } from "react";
import { Download, Eye, ExternalLink, Pause, Play, RefreshCw, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { fromDay, untilDay } from "@/domain/photos";
import { OPTION_CARD } from "@/features/settings/card";
import { useHydrated } from "@/components/use-hydrated";
import { changeQr, deleteFiles, removeStep, saveSettings, startTrial } from "./actions";
import { ConfirmDialog } from "./ConfirmDialog";
import type { SettingsPage } from "./data";
import { CopyButton, WRAP } from "./parts";
import { QrImage, saveQr } from "./QrImage";
import { useAct } from "./use-act";

export type Page = Extract<SettingsPage, { kind: "ok" }>;

function windowText({ opensOn, closesOn }: Page): string {
  if (!opensOn || !closesOn) {
    return "La data non è ancora scelta: potete preparare e provare tutto, ma si caricherà solo dopo.";
  }
  const year = closesOn.slice(0, 4);
  return `Si carica ${fromDay(opensOn)} ${untilDay(closesOn).replace(/^fino /, "")} ${year}.`;
}

/** The switch, "Ferma i caricamenti" and "Fai una prova". */
export function CollectionCard({ page }: { page: Page }) {
  const hydrated = useHydrated();
  const { pending, act, notice } = useAct();
  const busy = pending || !hydrated;
  const noService = !page.usable;
  return (
    <section aria-labelledby="raccolta" className={OPTION_CARD}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="raccolta" className="text-section">
            {page.enabled ? "Raccolta accesa" : "Raccolta spenta"}
          </h2>
          <p className="text-muted-foreground text-sm">{windowText(page)}</p>
        </div>
        <Switch
          checked={page.enabled}
          disabled={busy || !page.canWrite || (noService && !page.enabled)}
          aria-label="Raccolta delle foto"
          aria-describedby={noService ? "raccolta-perche" : undefined}
          className="mt-1"
          onCheckedChange={(enabled) =>
            act("la modifica alla raccolta", () => saveSettings(page.version, { enabled }))
          }
        />
      </div>
      {noService ? (
        <p id="raccolta-perche" className="font-semibold">
          {page.enabled
            ? "Nessuno spazio può ricevere file: gli ospiti leggono “Per ora non si può caricare”."
            : "Nessuno spazio collegato. Per accendere la raccolta collegatene uno in “Dove stanno le foto”."}
        </p>
      ) : null}
      {page.stopped ? (
        <p className="font-semibold">Caricamenti fermi: gli ospiti non possono caricare.</p>
      ) : null}
      {page.canWrite ? (
        <div className="border-border grid gap-2 border-t pt-4 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
          <Button
            type="button"
            variant="outline"
            className={WRAP}
            disabled={busy || page.version === null}
            onClick={() =>
              act("la modifica alla raccolta", () =>
                saveSettings(page.version, { stopped: !page.stopped }),
              )
            }
          >
            {page.stopped ? <Play aria-hidden /> : <Pause aria-hidden />}
            {page.stopped ? "Riapri i caricamenti" : "Ferma i caricamenti"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={WRAP}
            disabled={busy || noService}
            onClick={() => act("la prova", startTrial)}
          >
            <Eye aria-hidden />
            {page.trial ? "Nuova prova" : "Fai una prova"}
          </Button>
        </div>
      ) : null}
      {notice}
    </section>
  );
}

function canShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

function Address({ url }: { url: string }) {
  return (
    <p className="bg-muted rounded-lg p-3 text-sm break-all select-all" data-testid="photo-address">
      {url}
    </p>
  );
}

/** The one QR of the guests (AC2): copy, share, save as a picture, change. */
export function QrCard({ page }: { page: Page }) {
  const hydrated = useHydrated();
  const { pending, act, notice } = useAct();
  if (!page.qr) return null;
  const { url } = page.qr;
  return (
    <section aria-labelledby="qr" className={OPTION_CARD}>
      <div>
        <h2 id="qr" className="text-section">
          Il QR per gli invitati
        </h2>
        <p className="text-muted-foreground text-sm">
          {page.enabled
            ? "Lo stesso per tutti: chi lo inquadra può caricare."
            : "La raccolta è spenta: adesso chi lo inquadra non trova niente."}
        </p>
      </div>
      <div className="flex justify-center">
        <QrImage text={url} label="Codice QR della pagina degli invitati" />
      </div>
      <Address url={url} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
        <CopyButton text={url} label="Copia l'indirizzo" />
        <Button
          type="button"
          variant="outline"
          className={WRAP}
          disabled={!hydrated}
          onClick={() => saveQr(url, "qr-foto-degli-ospiti.png")}
        >
          <Download aria-hidden />
          Salva come immagine
        </Button>
        {hydrated && canShare() ? (
          <Button
            type="button"
            variant="outline"
            className={WRAP}
            onClick={() => {
              // Closing the share sheet is not an error.
              navigator.share({ url }).catch(() => undefined);
            }}
          >
            <Share2 aria-hidden />
            Condividi
          </Button>
        ) : null}
        {page.canWrite ? (
          <ConfirmDialog
            trigger={
              <Button
                type="button"
                variant="ghost"
                className={`${WRAP} col-span-full`}
                disabled={pending}
              >
                <RefreshCw aria-hidden />
                Cambia il codice
              </Button>
            }
            title="Cambiare il codice?"
            description="Il QR e l'indirizzo di adesso smettono di funzionare subito, anche sui cartoncini già stampati. Le foto già arrivate restano. Non si può tornare indietro."
            confirm="Cambia il codice"
            onConfirm={() => act("il cambio del codice", () => changeQr(page.qrId!))}
          />
        ) : null}
      </div>
      {notice}
    </section>
  );
}

const WHEN = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

/** The trial address (AC8) and the trial files. Shown while one of the two exists. */
export function TrialCard({ page }: { page: Page }) {
  const { pending, act, notice } = useAct();
  const [removing, setRemoving] = useState(false);
  if (!page.trial && page.trialFiles === 0) return null;
  return (
    <section aria-labelledby="prova" className={OPTION_CARD}>
      <div>
        <h2 id="prova" className="text-section">
          La prova
        </h2>
        <p className="text-muted-foreground text-sm">
          {page.trial
            ? `Inquadrate con il telefono. Vale fino a ${WHEN.format(new Date(page.trial.until!))}.`
            : "L'indirizzo di prova è scaduto."}
        </p>
      </div>
      {page.trial ? (
        <>
          <div className="flex justify-center">
            <QrImage text={page.trial.url} label="Codice QR della pagina di prova" />
          </div>
          <Address url={page.trial.url} />
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
            <CopyButton text={page.trial.url} label="Copia l'indirizzo" />
            <Button asChild variant="outline" className={WRAP}>
              <a href={page.trial.url} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden />
                Apri la prova
              </a>
            </Button>
          </div>
        </>
      ) : null}
      <p>
        {page.trialFiles === 0
          ? "Nessun file di prova."
          : page.trialFiles === 1
            ? "1 file di prova: gli invitati non lo vedono."
            : `${page.trialFiles} file di prova: gli invitati non li vedono.`}
      </p>
      {page.canWrite && page.trialFiles > 0 ? (
        <ConfirmDialog
          trigger={
            <Button
              type="button"
              variant="outline"
              className={`${WRAP} sm:self-start`}
              disabled={pending || removing}
            >
              Elimina le prove
            </Button>
          }
          title="Eliminare le prove?"
          description="I file caricati con la prova vengono cancellati anche dallo spazio online. Non si può annullare."
          confirm="Elimina le prove"
          onConfirm={() =>
            act(
              "l'eliminazione delle prove",
              () => deleteFiles(true),
              async () => {
                setRemoving(true);
                await removeAll();
                setRemoving(false);
              },
            )
          }
        />
      ) : null}
      {notice}
    </section>
  );
}

/** Repeats the batches while something goes and something is left. Returns what is left, null = no answer. */
export async function removeAll(onLeft?: (left: number) => void): Promise<number | null> {
  try {
    for (;;) {
      const step = await removeStep();
      if (!step.ok) return null;
      onLeft?.(step.left);
      if (step.left === 0 || step.removed === 0) return step.left;
    }
  } catch {
    return null;
  }
}
