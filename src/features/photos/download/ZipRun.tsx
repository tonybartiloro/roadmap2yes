"use client";

/** The other computers: numbered zip parts, one at a time, ticked when done (AC14). */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Circle,
  CircleAlert,
  CircleCheck,
  CirclePause,
  CircleStop,
  Clock,
  Download,
  FileArchive,
  Loader2,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { sizeText, ZIP_PART_BYTES } from "@/domain/photos";
import type { PageFile } from "./data";
import { createZipDownload, type ZipPart, type ZipState } from "./engine";
import { browserDeps, browserSave, browserTicks } from "./engine-browser";
import {
  ACTION,
  Card,
  driveTry,
  fileCount,
  MissingCard,
  Outcome,
  Progress,
  useWhileRunning,
} from "./parts";

const WORDS: Record<ZipPart["status"], string> = {
  todo: "Da scaricare",
  running: "In arrivo",
  done: "Fatta",
  partial: "Incompleta",
  failed: "Non riuscita",
};

const ICONS: Record<ZipPart["status"], React.ReactNode> = {
  todo: <Circle className="text-muted-foreground" />,
  running: <Loader2 className="text-primary motion-safe:animate-spin" />,
  done: <CircleCheck className="text-primary" />,
  partial: <CircleAlert className="text-destructive" />,
  failed: <CircleAlert className="text-destructive" />,
};

function outcome(state: ZipState) {
  if (state.status === "limit") {
    return {
      icon: <Clock />,
      title: "Lo spazio online per oggi non dà altri file",
      detail: "Riprovate domani: le parti con la spunta restano fatte.",
    };
  }
  if (state.status === "offline") {
    return {
      icon: <WifiOff />,
      title: "Il collegamento si è interrotto",
      detail: "Le parti con la spunta sono fatte: ripartiamo dalle altre.",
    };
  }
  if (state.status === "stopped") {
    return {
      icon: <CirclePause />,
      title: "Fermato",
      detail: "Le parti con la spunta sono fatte: ripartiamo dalle altre.",
    };
  }
  return null;
}

export function ZipRun({ files, driveUrl }: { files: PageFile[]; driveUrl: string | null }) {
  const [{ engine, drive }] = useState(() => {
    const drive = driveTry(files);
    const deps = { ...browserDeps(drive.batch), save: browserSave, ticks: browserTicks };
    return { drive, engine: createZipDownload(deps, files) };
  });
  const state = useSyncExternalStore(engine.subscribe, engine.state, engine.state);
  const heading = useRef<HTMLHeadingElement>(null);
  const running = state.status === "running";
  const ran = useRef(false);

  useWhileRunning(running, engine.networkLost);
  useEffect(() => () => engine.dispose(), [engine]);
  useEffect(() => {
    if (running) ran.current = true;
    else if (ran.current) heading.current?.focus();
  }, [running]);

  const count = state.parts.length;
  const done = state.parts.filter((p) => p.status === "done").length;
  const doneBytes = state.parts.reduce((sum, p) => sum + p.doneBytes, 0);
  const run = (start: () => Promise<void>) => {
    drive.again();
    void start();
  };
  const all = () => run(engine.downloadAll);
  const hasButton = (part: ZipPart) =>
    part.status === "done" || part.status === "partial" || part.status === "failed";
  // the column of the buttons is there for all rows or for none, so the words stay in line
  const buttons = state.parts.some(hasButton);

  let top;
  if (running) {
    top = (
      <Card>
        <Outcome
          icon={<Loader2 className="motion-safe:animate-spin" />}
          title="Tenete aperta questa pagina"
          detail="Ogni parte, quando è pronta, va nei vostri download."
        />
        <Progress
          doneBytes={doneBytes}
          totalBytes={state.totalBytes}
          left={`${done} di ${count} ${count === 1 ? "parte" : "parti"}`}
          right={`restano ${sizeText(Math.max(0, state.totalBytes - doneBytes))}`}
        />
        <Button type="button" variant="outline" className={ACTION} onClick={engine.stop}>
          <CircleStop aria-hidden />
          Ferma
        </Button>
      </Card>
    );
  } else if (done === count) {
    top = (
      <Card>
        <Outcome
          ref={heading}
          icon={<CircleCheck />}
          title={`Fatto: ${fileCount(state.totalFiles)}, ${sizeText(state.totalBytes)}`}
          detail="I file zip sono nei vostri download: apriteli per vedere le foto."
        />
      </Card>
    );
  } else {
    const ended = outcome(state);
    const size = sizeText(ZIP_PART_BYTES);
    top = (
      <Card>
        {ended ? (
          <Outcome ref={heading} {...ended} />
        ) : (
          <Outcome
            ref={heading}
            icon={<FileArchive />}
            title={
              count === 1 ? "Vi diamo un file zip" : `Vi diamo ${count} file zip da circa ${size}`
            }
            detail="Questo browser non può scrivere in una cartella. Con Chrome o Edge è più semplice."
          />
        )}
        <Button type="button" className={ACTION} onClick={all}>
          <Download aria-hidden />
          {ended || done > 0
            ? "Scarica le parti che mancano"
            : count === 1
              ? "Scarica il file zip"
              : "Scarica le parti"}
        </Button>
      </Card>
    );
  }

  return (
    <>
      {top}
      <Card className="!py-2 md:!py-3">
        <ol aria-label="Parti" className="divide-border divide-y">
          {state.parts.map((part, index) => {
            const again = part.status === "partial" || part.status === "failed";
            return (
              <li
                key={index}
                className="grid min-h-14 grid-cols-[1.25rem_minmax(0,1fr)_4.5rem_auto] items-center gap-x-3 py-1 sm:grid-cols-[1.25rem_minmax(0,1fr)_5rem_14rem]"
              >
                <span aria-hidden className="[&_svg]:size-5">
                  {ICONS[part.status]}
                </span>
                <span className="font-semibold tabular-nums">
                  Parte {index + 1} di {count}
                </span>
                <span className="text-muted-foreground text-right tabular-nums">
                  {sizeText(part.bytes)}
                </span>
                <span className="flex flex-wrap items-center justify-end gap-x-3">
                  <span
                    className={again ? "text-destructive" : "text-muted-foreground tabular-nums"}
                  >
                    {part.status === "running" && part.bytes
                      ? `${Math.floor((part.doneBytes / part.bytes) * 100)}%`
                      : WORDS[part.status]}
                  </span>
                  {hasButton(part) ? (
                    <Button
                      type="button"
                      variant={again ? "outline" : "ghost"}
                      className="w-28 px-0"
                      disabled={running}
                      aria-label={`${again ? "Riprova" : "Riscarica"} la parte ${index + 1}`}
                      onClick={() => run(() => engine.downloadPart(index))}
                    >
                      {again ? "Riprova" : "Riscarica"}
                    </Button>
                  ) : buttons ? (
                    <span aria-hidden className="w-28 max-sm:hidden" />
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      </Card>
      <MissingCard missing={state.missing} driveUrl={driveUrl} saveable />
    </>
  );
}
