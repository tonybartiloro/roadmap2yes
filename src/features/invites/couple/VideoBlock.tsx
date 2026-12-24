"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { InviteContent } from "@/domain/invites";
import { createVideoRunner, type VideoRunner, type VideoState } from "../files/runner";
import { inviteFonts } from "../fonts";

/** The video of a card being made: the hook that runs it and the block that says how it goes. */

const IDLE: VideoState = { phase: "idle" };
const STARTING: VideoState = { phase: "preparing", percent: 0 };

/**
 * The video of the card on screen; `wanted` null = none is to be made. `wanted` must keep its identity while the card
 * is the same. `fileName`: the name the file goes out with, instead of the encoder's.
 */
export function useVideo(
  wanted: InviteContent | null,
  createRunner: typeof createVideoRunner = createVideoRunner,
  fileName?: string,
) {
  const runner = useRef<VideoRunner | null>(null);
  const [video, setVideo] = useState<VideoState>(IDLE);
  /** "Annulla". Without it, idle is only the moment before the work starts. */
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    const mine = createRunner({ fonts: inviteFonts });
    runner.current = mine;
    const off = mine.subscribe(() => setVideo(mine.state()));
    return () => {
      off();
      mine.dispose();
      runner.current = null;
    };
  }, [createRunner]);
  useEffect(() => {
    if (wanted) runner.current?.open(wanted);
    else runner.current?.cancel();
  }, [wanted, createRunner]);
  const named = useMemo<VideoState>(
    () =>
      fileName && video.phase === "ready"
        ? { ...video, file: new File([video.file], fileName, { type: video.file.type }) }
        : video,
    [video, fileName],
  );
  return {
    video: wanted && named.phase === "idle" && !stopped ? STARTING : named,
    again: () => {
      setStopped(false);
      if (wanted) runner.current?.open(wanted);
    },
    cancel: () => {
      setStopped(true);
      runner.current?.cancel();
    },
  };
}

export type VideoWords = Readonly<{ slow: string; unsupported: string; failed: string; stopped: string }>;

/** Progress, "Annulla", what went wrong and how to try again. Shown only while a video is wanted. */
export function VideoBlock({
  video,
  words,
  onCancel,
  onAgain,
}: {
  video: VideoState;
  words: VideoWords;
  onCancel: () => void;
  onAgain: () => void;
}) {
  const making = video.phase === "preparing";
  const slow = video.phase === "preparing" && video.slow === true;
  const percent = video.phase === "preparing" ? video.percent : 0;
  const ready = video.phase === "ready";
  /** Said out loud every quarter, not at every percent (design 6). */
  const spoken = ready
    ? "Video pronto"
    : making
      ? percent < 25
        ? "Preparo il video"
        : `Preparo il video: ${Math.floor(percent / 25) * 25}%`
      : "";

  return (
    // as tall as the progress: the big button does not move when the video is ready
    <div className="flex min-h-24 flex-col gap-2">
      <p role="status" className={ready ? "text-base font-medium" : "sr-only"}>
        {spoken}
      </p>
      {making ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-base">{`Preparo il video… ${percent}%`}</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
              Annulla
            </Button>
          </div>
          <Progress value={percent} aria-label="Preparo il video" />
          <p className="text-muted-foreground text-sm">Tieni aperta questa pagina.</p>
          {slow ? (
            <p role="status" className="text-base">
              {words.slow}
            </p>
          ) : null}
        </>
      ) : null}
      {video.phase === "failed" ? (
        <p role="alert" className="text-base">
          {video.reason === "unsupported" ? words.unsupported : video.reason === "too-slow" ? words.slow : words.failed}
        </p>
      ) : null}
      {video.phase === "idle" ? <p className="text-base">{words.stopped}</p> : null}
      {video.phase === "idle" || (video.phase === "failed" && video.reason !== "unsupported") ? (
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={onAgain}>
          {video.phase === "idle" ? "Prepara il video" : "Riprova"}
        </Button>
      ) : null}
    </div>
  );
}
