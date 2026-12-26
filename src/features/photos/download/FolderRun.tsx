"use client";

/** Chrome and Edge: the files go one by one into a folder the couple chooses (AC14). */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CircleCheck,
  CirclePause,
  CircleStop,
  Clock,
  Folder as FolderIcon,
  FolderOpen,
  HardDrive,
  Loader2,
  Play,
  RotateCcw,
  TriangleAlert,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { sizeText } from "@/domain/photos";
import type { PageFile } from "./data";
import { createFolderDownload, type Folder, type FolderState } from "./engine";
import { browserDeps, folderFromHandle } from "./engine-browser";
import {
  ACTION,
  Announce,
  Card,
  driveTry,
  fileCount,
  MissingCard,
  Outcome,
  Progress,
  useWhileRunning,
} from "./parts";

type Picker = (options: { mode: "readwrite" }) => Promise<FileSystemDirectoryHandle>;

const NOT_CHOSEN =
  "Nessuna cartella scelta. Il browser ne rifiuta alcune, come Documenti o Scaricati: createne una nuova al loro interno.";

const SAME_FOLDER = "Scegliete la stessa cartella: ripartiamo da lì.";

function stopped(state: FolderState) {
  const left = state.totalFiles - state.doneFiles;
  const many = left === 1 ? "Ne manca 1." : `Ne mancano ${left}.`;
  switch (state.status) {
    case "offline":
      return {
        icon: <WifiOff />,
        title: "Il collegamento si è interrotto",
        detail: `${many} ${SAME_FOLDER}`,
      };
    case "limit":
      return {
        icon: <Clock />,
        title: "Lo spazio online per oggi non dà altri file",
        detail: "Riprovate domani: ripartiamo da qui.",
      };
    case "disk_full":
      return {
        icon: <HardDrive />,
        title: "Sul disco non c’è più posto",
        detail: "Liberatelo, poi premete Riprendi.",
      };
    case "permission":
      return {
        icon: <TriangleAlert />,
        title: "Il browser non può più scrivere nella cartella",
        detail: `${many} ${SAME_FOLDER}`,
      };
    case "folder":
      return {
        icon: <TriangleAlert />,
        title: "Non riusciamo a usare la cartella",
        detail: "Premete Riprendi e scegliete di nuovo una cartella.",
      };
    default:
      return { icon: <CirclePause />, title: "Fermato", detail: `${many} ${SAME_FOLDER}` };
  }
}

export function FolderRun({ files, driveUrl }: { files: PageFile[]; driveUrl: string | null }) {
  const [{ engine, drive }] = useState(() => {
    const drive = driveTry(files);
    return { drive, engine: createFolderDownload(browserDeps(drive.batch), files) };
  });
  const state = useSyncExternalStore(engine.subscribe, engine.state, engine.state);
  const folder = useRef<Folder | null>(null);
  const outcome = useRef<HTMLHeadingElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const running = state.status === "running";

  useWhileRunning(running, engine.networkLost);
  // leaving the page inside the app: nothing goes on in the background
  useEffect(() => () => engine.stop(), [engine]);
  useEffect(() => {
    if (state.status !== "idle" && state.status !== "running") outcome.current?.focus();
  }, [state.status]);

  const run = useCallback(() => {
    if (!folder.current) return;
    drive.again();
    void engine.start(folder.current);
  }, [drive, engine]);

  async function choose() {
    setProblem(null);
    setChoosing(true);
    try {
      const pick = (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker;
      folder.current = folderFromHandle(await pick.call(window, { mode: "readwrite" }));
      run();
    } catch {
      // the window closed and a folder the browser refuses give the same error
      setProblem(NOT_CHOSEN);
    } finally {
      setChoosing(false);
    }
  }

  const bytesLeft = Math.max(0, state.totalBytes - state.doneBytes);
  const progress = (
    <Progress
      doneBytes={state.doneBytes}
      totalBytes={state.totalBytes}
      left={`${state.doneFiles} di ${fileCount(state.totalFiles)}`}
      right={`restano ${bytesLeft ? sizeText(bytesLeft) : "0 MB"}`}
    />
  );
  const chooseButton = (label: string, icon: React.ReactNode) => (
    <Button type="button" className={ACTION} disabled={choosing} onClick={() => void choose()}>
      {icon}
      {label}
    </Button>
  );
  const alert = problem ? (
    <p role="alert" className="text-destructive">
      {problem}
    </p>
  ) : null;

  if (state.status === "idle") {
    return (
      <Card>
        <Outcome
          icon={<FolderIcon />}
          title="Scegliete una cartella vuota, meglio nuova"
          detail="Ci mettiamo tutti i file, uno per uno."
        />
        {files.some((f) => f.space === "b2") ? (
          <p className="text-muted-foreground text-sm">
            Backblaze dà gratis solo una certa quantità di file al giorno: se si ferma, riprendete
            domani dallo stesso punto.
          </p>
        ) : null}
        {chooseButton("Scegli la cartella", <FolderOpen aria-hidden />)}
        {alert}
      </Card>
    );
  }

  if (running) {
    return (
      <Card>
        <Outcome
          icon={<Loader2 className="motion-safe:animate-spin" />}
          title="Tenete aperta questa pagina"
          detail="Il computer può lavorare da solo: non chiudete la scheda."
        />
        {progress}
        <Announce done={state.doneFiles} total={state.totalFiles} />
        <Button type="button" variant="outline" className={ACTION} onClick={engine.stop}>
          <CircleStop aria-hidden />
          Ferma
        </Button>
      </Card>
    );
  }

  const missing = state.missing.length;
  if (state.status === "done") {
    return (
      <>
        <Card>
          <Outcome
            ref={outcome}
            icon={missing ? <TriangleAlert /> : <CircleCheck />}
            title={
              missing
                ? `Fatto, tranne ${fileCount(missing)}`
                : `Fatto: ${fileCount(state.totalFiles)}, ${sizeText(state.totalBytes)}`
            }
            {...(missing
              ? {
                  detail: state.listName
                    ? `${missing === 1 ? "È" : "Sono"} nell’elenco ${state.listName}, nella cartella.`
                    : "L’elenco è qui sotto.",
                }
              : { detail: "Sono tutti nella cartella che avete scelto." })}
          />
          {missing ? (
            <Button type="button" className={ACTION} onClick={run}>
              <RotateCcw aria-hidden />
              {missing === 1 ? "Riprova questo file" : `Riprova questi ${missing}`}
            </Button>
          ) : null}
        </Card>
        <MissingCard missing={state.missing} driveUrl={driveUrl} saveable={!state.listName} />
      </>
    );
  }

  return (
    <>
      <Card>
        <Outcome ref={outcome} {...stopped(state)} />
        {progress}
        {chooseButton("Riprendi", <Play aria-hidden />)}
        {alert}
      </Card>
      <MissingCard missing={state.missing} driveUrl={driveUrl} saveable />
    </>
  );
}
