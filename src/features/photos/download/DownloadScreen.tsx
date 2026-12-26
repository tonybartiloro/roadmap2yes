"use client";

/**
 * "Scarica tutto" (AC14): how many and how big first, then the way this device can take them: a folder (Chrome,
 * Edge), zip parts (other computers), or the explanation (phone and tablet: the pointer decides, not the browser).
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { Copy, Images, ImageOff, Monitor, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sizeText } from "@/domain/photos";
import type { DownloadPage } from "./data";
import { FolderRun } from "./FolderRun";
import { ACTION, Card, fileCount, Outcome } from "./parts";
import { ZipRun } from "./ZipRun";

type Way = "touch" | "folder" | "zip";

const never = () => () => {};
const way = (): Way =>
  window.matchMedia("(pointer: coarse)").matches
    ? "touch"
    : "showDirectoryPicker" in window
      ? "folder"
      : "zip";

/**
 * The browser may reach the services only from a document with this page's own policy (next.config): reached by a
 * link inside the app, the document is loaded again.
 */
function useOwnDocument() {
  useEffect(() => {
    const [entry] = performance.getEntriesByType("navigation");
    if (entry && new URL(entry.name).pathname !== window.location.pathname) {
      window.location.reload();
    }
  }, []);
}

/** The phone's way out: the address to open on a computer, and the single files. */
function Touch({ bytes }: { bytes: number }) {
  const [address, setAddress] = useState<string | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Indirizzo copiato.");
    } catch {
      setAddress(window.location.href);
    }
  }
  return (
    <Card>
      <Outcome
        icon={<Monitor />}
        title={`Sono ${sizeText(bytes)}: serve un computer`}
        detail="Aprite questa pagina da un computer per scaricarli tutti insieme."
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button type="button" className={ACTION} onClick={() => void copy()}>
          <Copy aria-hidden />
          Copia l’indirizzo della pagina
        </Button>
        <Button asChild variant="outline" className={ACTION}>
          <a href="/invitati/foto">
            <Images aria-hidden />
            Scegli i file uno per uno
          </a>
        </Button>
      </div>
      {address ? <p className="text-sm break-all select-all">{address}</p> : null}
    </Card>
  );
}

export function DownloadScreen({ page }: { page: DownloadPage }) {
  useOwnDocument();
  // unknown until the browser is there
  const how = useSyncExternalStore<Way | null>(never, way, () => null);
  // the list of this visit: a new read of the page does not change what is being downloaded
  const [files] = useState(page.files);
  const bytes = files.reduce((sum, file) => sum + file.bytes, 0);

  const summary = files.length ? (
    <p className="text-xl font-semibold text-balance tabular-nums md:text-2xl">
      {fileCount(files.length)}, {sizeText(bytes)}
      {page.hidden ? (
        <span className="text-muted-foreground font-normal">
          , {page.hidden === 1 ? "compreso 1 nascosto" : `compresi ${page.hidden} nascosti`}
        </span>
      ) : null}
    </p>
  ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {summary}
      {page.left > 0 ? (
        <p className="border-border flex items-start gap-3 rounded-lg border p-4">
          <Unplug aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            {page.left === 1
              ? "Un altro è in uno spazio scollegato: ricollegatelo per averlo."
              : `Altri ${page.left} sono in uno spazio scollegato: ricollegateli per averli.`}
          </span>
        </p>
      ) : null}
      {!files.length ? (
        <div className="bg-card shadow-card flex flex-col items-center gap-3 rounded-xl p-8 text-center">
          <ImageOff aria-hidden className="text-primary size-8" />
          <p className="font-semibold">Non c’è ancora niente da scaricare.</p>
          <Button asChild variant="outline">
            <a href="/invitati/foto">Torna alle foto</a>
          </Button>
        </div>
      ) : how === "touch" ? (
        <Touch bytes={bytes} />
      ) : how === "folder" ? (
        <FolderRun files={files} driveUrl={page.driveUrl} />
      ) : how === "zip" ? (
        <ZipRun files={files} driveUrl={page.driveUrl} />
      ) : (
        <div className="bg-card shadow-card h-40 rounded-xl motion-safe:animate-pulse" />
      )}
    </div>
  );
}
