"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  Eye,
  Pause,
  Play,
  Printer,
  QrCode,
  RefreshCw,
  Share2,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/components/use-hydrated";
import { sizeText } from "@/domain/photos";
import { changeQr, saveSettings, startTrial } from "@/features/photos/settings/actions";
import { ConfirmDialog } from "@/features/photos/settings/ConfirmDialog";
import { CopyButton, WRAP } from "@/features/photos/settings/parts";
import { QrImage, saveQr } from "@/features/photos/settings/QrImage";
import { useAct } from "@/features/photos/settings/use-act";
import { cn } from "@/lib/utils";
import type { PhotosData } from "./data";
import { CARD, collectionStatus, countText, fromPeople } from "./model";

export type Page = Extract<PhotosData, { kind: "ok" }>;

const SETTINGS = "/altro/foto-ospiti";

const DOT: Record<"open" | "quiet" | "fault", string> = {
  open: "bg-success",
  quiet: "bg-muted-foreground",
  fault: "bg-destructive",
};

/** State, how many, how much room, and the one action of the moment. */
export function StatusCard({ page, onQr }: { page: Page; onQr: () => void }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const { pending, act, notice } = useAct();
  const busy = pending || !hydrated;
  const status = collectionStatus(page);
  const { used, left } = page.space;
  const share = left === null || used + left === 0 ? null : used / (used + left);
  const people = fromPeople(page.counts.people);
  const save = (fields: { enabled?: boolean; stopped?: boolean }) =>
    act(
      "la modifica alla raccolta",
      () => saveSettings(page.version, fields),
      () => router.refresh(),
    );
  return (
    <section aria-label="La raccolta" className={cn(CARD, "flex min-w-0 flex-col gap-3")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="bg-muted inline-flex min-h-7 items-center gap-2 rounded-full px-3 text-sm font-semibold">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[status.tone])} />
          {status.label}
        </p>
        {status.note ? <p className="text-muted-foreground text-sm">{status.note}</p> : null}
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-heading text-2xl">
          {countText(page.counts.photos, page.counts.videos)}
        </span>
        {people ? <span className="text-muted-foreground">{people}</span> : null}
      </p>
      <div className="flex flex-col gap-1.5">
        <p className="flex flex-wrap justify-between gap-x-3 text-sm tabular-nums">
          <span>
            Occupano <strong>{used === 0 ? "0\u00a0MB" : sizeText(used)}</strong>
          </span>
          {left === null ? null : (
            <span className="text-muted-foreground">restano {sizeText(left, "down")}</span>
          )}
        </p>
        {share === null ? null : (
          <span aria-hidden className="bg-muted block h-2 overflow-hidden rounded-full">
            <span
              className="bg-primary block h-full rounded-full"
              style={{ width: `${used === 0 ? 0 : Math.max(3, Math.min(100, share * 100))}%` }}
            />
          </span>
        )}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1 lg:gap-2">
        {page.qr ? (
          <Button
            type="button"
            className="px-3 max-[359px]:w-full lg:hidden"
            disabled={!hydrated}
            onClick={onQr}
          >
            <QrCode aria-hidden />
            Il QR
          </Button>
        ) : null}
        {!page.canWrite ? null : !page.enabled ? (
          page.usable ? (
            <Button
              type="button"
              className="max-[359px]:flex-1 max-[359px]:px-3"
              disabled={busy}
              onClick={() => save({ enabled: true })}
            >
              <Play aria-hidden className="max-[359px]:!hidden" />
              Accendi la raccolta
            </Button>
          ) : (
            <Button asChild>
              <Link href={SETTINGS}>Collega uno spazio</Link>
            </Button>
          )
        ) : (
          <Button
            type="button"
            variant="outline"
            className="flex-1 px-3 max-lg:text-[15px] lg:flex-none lg:px-5"
            disabled={busy}
            onClick={() => save({ stopped: !page.stopped })}
          >
            {page.stopped ? (
              <Play aria-hidden className="max-lg:!hidden" />
            ) : (
              <Pause aria-hidden className="max-lg:!hidden" />
            )}
            {page.stopped ? "Riapri i caricamenti" : "Ferma i caricamenti"}
          </Button>
        )}
        <Button asChild variant="outline" size="icon" className="ml-auto lg:ml-0">
          <Link href={SETTINGS} aria-label="Impostazioni delle foto">
            <SlidersHorizontal aria-hidden />
          </Link>
        </Button>
      </div>
      {notice}
    </section>
  );
}

/** The guests' QR and what can be done with it: the card on a computer, the sheet on a phone. */
export function QrPanel({ page, stacked = false }: { page: Page; stacked?: boolean }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const { pending, act, notice } = useAct();
  if (!page.qr) {
    return (
      <p className="text-muted-foreground">
        Il QR nasce quando accendete la raccolta: poi lo salvate, lo stampate e lo mettete sui
        tavoli.
      </p>
    );
  }
  const { id, url } = page.qr;
  const share = hydrated && typeof navigator.share === "function";
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        className={cn(
          "flex gap-3",
          stacked
            ? "flex-col items-center"
            : "flex-col items-center sm:flex-row sm:flex-wrap sm:justify-center",
        )}
      >
        <div
          className={cn(
            "border-border flex shrink-0 justify-center rounded-lg border bg-white",
            stacked ? "w-52" : "w-36",
          )}
        >
          <QrImage text={url} label="Codice QR della pagina degli invitati" />
        </div>
        {/* Beside the code there can be little room, on any screen: smaller words, and under 13rem the buttons go below it. */}
        <div
          className={cn("@container w-full min-w-0", !stacked && "sm:w-auto sm:flex-[1_1_13rem]")}
        >
          <div className="flex flex-col gap-2 @max-[15rem]:[&_:is(a,button)]:gap-1.5 @max-[15rem]:[&_:is(a,button)]:px-1.5 @max-[15rem]:[&_:is(a,button)]:text-sm">
            <Button
              type="button"
              className={cn(WRAP, "px-3")}
              disabled={!hydrated}
              onClick={() => saveQr(url, "qr-foto-degli-ospiti.png")}
            >
              <Download aria-hidden />
              Salva come immagine
            </Button>
            <Button asChild variant="outline" className={cn(WRAP, "px-3")}>
              <Link href="/invitati/foto/cartoncino">
                <Printer aria-hidden />
                Cartoncino da stampare
              </Link>
            </Button>
            <CopyButton text={url} label="Copia il link" />
            {share ? (
              <Button
                type="button"
                variant="outline"
                className={WRAP}
                // closing the share sheet is not an error
                onClick={() => void navigator.share({ url }).catch(() => undefined)}
              >
                <Share2 aria-hidden />
                Condividi
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {page.canWrite ? (
        <div className="border-border flex flex-wrap items-center justify-between gap-x-3 border-t pt-2">
          <Button
            type="button"
            variant="ghost"
            className="-ml-3 px-3"
            disabled={pending || !page.usable}
            onClick={() =>
              act("la prova", startTrial, () => router.push("/altro/foto-ospiti#prova"))
            }
          >
            <Eye aria-hidden />
            Fai una prova
          </Button>
          <ConfirmDialog
            trigger={
              <Button
                type="button"
                variant="ghost"
                className="-mr-3 ml-auto px-3"
                disabled={pending}
              >
                <RefreshCw aria-hidden />
                Cambia il codice
              </Button>
            }
            title="Cambiare il codice?"
            description="Il QR e l'indirizzo di adesso smettono di funzionare subito, anche sui cartoncini già stampati. Le foto già arrivate restano. Non si può tornare indietro."
            confirm="Cambia il codice"
            onConfirm={() =>
              act(
                "il cambio del codice",
                () => changeQr(id),
                () => router.refresh(),
              )
            }
          />
        </div>
      ) : null}
      {notice}
    </div>
  );
}
