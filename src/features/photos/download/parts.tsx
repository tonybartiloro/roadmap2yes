"use client";

/** The pieces "Scarica tutto" shares between the folder and the zip parts. */
import { useEffect, type ReactNode, type Ref } from "react";
import { FileDown, FolderOpen, Images } from "lucide-react";
import { plural } from "@/components/format";
import { Button } from "@/components/ui/button";
import { missingCsv, MISSING_LIST_NAME, sizeText, type Missed } from "@/domain/photos";
import { CARD } from "@/features/photos/couple/model";
import { cn } from "@/lib/utils";
import { downloadBatch } from "./actions";
import type { PageFile } from "./data";
import { DRIVE_REFUSED, tryingDrive } from "./drive-try";

export const fileCount = (n: number) => plural(n, "file", "file");

/** Buttons of a card: as wide as the card on a phone, as their words from a tablet on. */
export const ACTION =
  // at 320 px the longest words still stand on one line beside their icon
  "h-12 w-full gap-2 whitespace-normal max-[359px]:px-2 max-[359px]:text-sm sm:w-auto sm:self-start";

/** The server action, with the try of Drive in front of it. */
export function driveTry(files: readonly PageFile[]) {
  return tryingDrive(
    downloadBatch,
    new Set(files.filter((f) => f.space === "drive").map((f) => f.id)),
    { fetch: (url, init) => fetch(url, init), isOnline: () => navigator.onLine },
  );
}

/**
 * While the files arrive: says offline at once, and asks before the page is left, also by a link inside the app
 * (which the browser's own warning does not see).
 */
export function useWhileRunning(running: boolean, networkLost: () => void) {
  useEffect(() => {
    if (!running) return;
    const unload = (event: BeforeUnloadEvent) => event.preventDefault();
    const click = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!link || link.hasAttribute("download") || link.getAttribute("target") === "_blank")
        return;
      if (!window.confirm("Il download si ferma. Lasciare la pagina?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("offline", networkLost);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("offline", networkLost);
      document.removeEventListener("click", click, true);
    };
  }, [running, networkLost]);
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(CARD, "flex min-w-0 flex-col gap-4", className)}>{children}</div>;
}

/** What happened, the focus target when a run ends. */
export function Outcome({
  icon,
  title,
  detail,
  ref,
}: {
  icon: ReactNode;
  title: string;
  detail?: string;
  ref?: Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className="bg-soft text-foreground grid size-11 shrink-0 place-items-center rounded-full [&_svg]:size-5"
      >
        {icon}
      </span>
      {/* one line of title sits in the middle of the circle */}
      <div className="min-w-0 flex-1 pt-2.5">
        <h2
          ref={ref}
          tabIndex={-1}
          className="focus-visible:outline-ring leading-6 font-semibold text-balance"
        >
          {title}
        </h2>
        {detail ? <p className="text-muted-foreground mt-0.5">{detail}</p> : null}
      </div>
    </div>
  );
}

export function Progress({
  doneBytes,
  totalBytes,
  left,
  right,
}: {
  doneBytes: number;
  totalBytes: number;
  left: string;
  right: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <progress
        aria-label="Download"
        max={totalBytes || 1}
        value={Math.min(doneBytes, totalBytes)}
        className="bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary h-2.5 w-full appearance-none overflow-hidden rounded-full border-0"
      />
      <p className="flex justify-between gap-3 tabular-nums">
        <span>{left}</span>
        <span className="text-muted-foreground text-right">{right}</span>
      </p>
    </div>
  );
}

/** Said every 10 files, not at each one. */
export function Announce({ done, total }: { done: number; total: number }) {
  const step = Math.floor(done / 10) * 10;
  return (
    <p role="status" className="sr-only">
      {step > 0 ? `${step} di ${total} file` : ""}
    </p>
  );
}

function saveList(missing: readonly Missed[]) {
  const url = URL.createObjectURL(
    new Blob([missingCsv(missing)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = MISSING_LIST_NAME;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const SHOWN = 100;

/** The files that did not arrive, and how to get those of Drive when the browser may not read them. */
export function MissingCard({
  missing,
  driveUrl,
  saveable,
}: {
  missing: readonly Missed[];
  driveUrl: string | null;
  /** The list is offered as a file (in a folder it is already written). */
  saveable: boolean;
}) {
  if (!missing.length) return null;
  const fromDrive = missing.some((m) => m.reason === DRIVE_REFUSED);
  return (
    <section aria-labelledby="scarica-mancanti">
      <Card>
        <h2 id="scarica-mancanti" className="font-semibold">
          {missing.length === 1 ? "1 file non scaricato" : `${missing.length} file non scaricati`}
        </h2>
        {fromDrive ? (
          <div className="bg-soft flex flex-col gap-3 rounded-lg p-4">
            <p>
              Questo browser non può leggere i file direttamente da Google Drive. Si scaricano uno
              alla volta dalle foto, oppure dalla cartella su Google Drive.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button asChild variant="outline" className={ACTION}>
                <a href="/invitati/foto">
                  <Images aria-hidden />
                  Vai alle foto
                </a>
              </Button>
              {driveUrl ? (
                <Button asChild variant="outline" className={ACTION}>
                  <a href={driveUrl} target="_blank" rel="noopener noreferrer">
                    <FolderOpen aria-hidden />
                    Apri Google Drive
                  </a>
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        <ul className="divide-border max-h-80 divide-y overflow-y-auto">
          {missing.slice(0, SHOWN).map((m) => (
            <li key={m.id} className="flex flex-col py-2 first:pt-0 last:pb-0">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 [overflow-wrap:anywhere]">{m.name}</span>
                <span className="text-muted-foreground shrink-0 text-sm tabular-nums">
                  {sizeText(m.bytes)}
                </span>
              </span>
              <span className="text-muted-foreground text-sm">{m.reason}</span>
            </li>
          ))}
        </ul>
        {missing.length > SHOWN ? (
          <p className="text-muted-foreground text-sm">e altri {missing.length - SHOWN}</p>
        ) : null}
        {saveable ? (
          <Button
            type="button"
            variant="outline"
            className={ACTION}
            onClick={() => saveList(missing)}
          >
            <FileDown aria-hidden />
            Scarica l’elenco
          </Button>
        ) : null}
      </Card>
    </section>
  );
}
