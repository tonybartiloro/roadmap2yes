"use client";

/** What is looked at large: a photo, or a video that starts only when asked (AC10, BR15). */
import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GALLERY_TEXT } from "@/domain/photos/gallery";
import { sizeText } from "@/domain/photos";
import { cn } from "@/lib/utils";
import type { GalleryFile, PlayResponse } from "../../contract";
import { joinPieces } from "../video-pieces";
import { FAILED, fileLabel } from "./words";

/**
 * The small picture, already there from the grid, with the large one over it in the same place: nothing
 * jumps while it arrives, and the photo is never cut.
 */
export function Picture({ file }: { file: GalleryFile }) {
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const { preview, large } = file;
  const src = large ?? preview;
  if (!src || broken) {
    // No preview at all: the phone that sent it could not read it. An address that fails: the month's traffic.
    return (
      <span className="flex size-full items-center justify-center bg-white/5 px-16 text-center text-balance text-white/80">
        {src ? GALLERY_TEXT.noTraffic : GALLERY_TEXT.unreadable}
      </span>
    );
  }
  return (
    <span className="relative block size-full">
      {preview && preview !== src && !loaded ? (
        // eslint-disable-next-line @next/next/no-img-element -- our own route
        <img src={preview} alt="" className="absolute inset-0 size-full object-contain" />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- our own route */}
      <img
        src={src}
        alt={fileLabel(file)}
        onLoad={() => setLoaded(true)}
        onError={() => setBroken(true)}
        className={cn(
          "absolute inset-0 size-full object-contain transition-opacity duration-150 motion-reduce:transition-none",
          loaded ? "opacity-100" : "opacity-0",
        )}
      />
    </span>
  );
}

const PILL =
  "pointer-events-auto inline-flex min-h-12 items-center gap-2 rounded-full bg-black/68 px-5 font-semibold whitespace-nowrap text-white tabular-nums focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none";

type Step =
  | { at: "still"; problem?: string }
  | { at: "preparing"; percent: number }
  | { at: "ready"; src: string }
  | { at: "never"; text: string };

export function Video({
  file,
  play,
  onRefused,
}: {
  file: GalleryFile;
  play: () => Promise<PlayResponse | null>;
  /** The file is gone, or the gallery is: the viewer's to handle. */
  onRefused: (reason: "gone" | "off" | "link" | "paused") => void;
}) {
  const [step, setStep] = useState<Step>(() =>
    file.play ? { at: "still" } : { at: "never", text: GALLERY_TEXT.noVideo },
  );
  const stop = useRef<AbortController | null>(null);
  const made = useRef<string | null>(null);

  // Leaving the video stops the download and frees the memory.
  useEffect(
    () => () => {
      stop.current?.abort();
      if (made.current) URL.revokeObjectURL(made.current);
      made.current = null;
    },
    [],
  );

  async function watch() {
    const controller = new AbortController();
    stop.current = controller;
    setStep({ at: "preparing", percent: 0 });
    const answer = await play();
    if (controller.signal.aborted) return;
    if (!answer) return setStep({ at: "still", problem: FAILED });
    if (!answer.ok) {
      const { reason } = answer;
      if (reason === "retry" || reason === "busy" || reason === "bad_request") {
        return setStep({ at: "still", problem: FAILED });
      }
      setStep({ at: "still" });
      return onRefused(reason);
    }
    if (answer.how === "far") return setStep({ at: "ready", src: answer.url });
    if (answer.how === "none") return setStep({ at: "never", text: GALLERY_TEXT.noVideo });
    const joined = await joinPieces(answer, {
      signal: controller.signal,
      onProgress: (percent) => {
        if (!controller.signal.aborted) setStep({ at: "preparing", percent });
      },
    });
    if (controller.signal.aborted) return;
    if (!joined.ok) return setStep({ at: "never", text: GALLERY_TEXT.noVideo });
    made.current = URL.createObjectURL(joined.blob);
    setStep({ at: "ready", src: made.current });
  }

  if (step.at === "ready") {
    return (
      <video
        src={step.src}
        poster={file.large ?? file.preview ?? undefined}
        controls
        controlsList="nodownload"
        playsInline
        preload="metadata"
        aria-label={fileLabel(file)}
        onError={() => setStep({ at: "never", text: GALLERY_TEXT.unreadable })}
        className="size-full object-contain"
      />
    );
  }

  return (
    <div className="relative size-full">
      {file.large || file.preview ? <Picture file={file} /> : null}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
        {step.at === "never" ? (
          <p className="pointer-events-auto max-w-sm rounded-xl bg-black/80 px-4 py-3 text-center text-balance">
            {step.text}
          </p>
        ) : step.at === "preparing" ? (
          <div className="pointer-events-auto flex w-full max-w-xs flex-col items-center gap-3 rounded-xl bg-black/80 p-4">
            <p className="tabular-nums">Preparo il video… {step.percent}%</p>
            <progress
              aria-label="Preparo il video"
              max={100}
              value={step.percent}
              className="h-2 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-white [&::-webkit-progress-bar]:bg-white/25 [&::-webkit-progress-value]:bg-white"
            />
            <button
              type="button"
              className={cn(PILL, "border border-white/60")}
              onClick={() => {
                stop.current?.abort();
                setStep({ at: "still" });
              }}
            >
              Ferma
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <button type="button" className={PILL} onClick={() => void watch()}>
              <Play className="size-5 fill-current" aria-hidden="true" />
              Guarda · {sizeText(file.bytes)}
            </button>
            {step.problem ? (
              <p role="alert" className="rounded-xl bg-black/80 px-4 py-2 text-center text-base">
                {step.problem}
              </p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
