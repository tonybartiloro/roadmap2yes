"use client";

import { Film, Image as ImageIcon, Play } from "lucide-react";
import { useState } from "react";
import { durationText } from "@/domain/photos/gallery";
import { cn } from "@/lib/utils";
import type { GalleryFile } from "../../contract";
import { fileLabel, statePill } from "./words";

export const tileId = (id: string) => `galleria-${id}`;

const PILL =
  "absolute rounded-full bg-black/68 px-2 py-0.5 text-[13px] leading-5 font-semibold whitespace-nowrap text-white tabular-nums";

/** One square: its place is there before the picture, which fades in over grey. */
export function Tile({ file, onOpen }: { file: GalleryFile; onOpen: () => void }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const src = file.preview;
  const shown = src !== null && broken !== src;
  const Placeholder = file.kind === "video" ? Film : ImageIcon;
  const bottom = statePill(file) ?? (file.mine ? "Tu" : file.name);
  return (
    <li className="aspect-square min-w-0 [contain-intrinsic-size:auto_120px] [content-visibility:auto]">
      <button
        type="button"
        id={tileId(file.id)}
        onClick={onOpen}
        aria-label={fileLabel(file)}
        // the ring is inside: `content-visibility` cuts whatever is painted outside the square
        className="group bg-muted text-muted-foreground after:border-ring relative block size-full overflow-hidden rounded-md after:pointer-events-none after:absolute after:inset-0 after:rounded-md after:border-[3px] after:opacity-0 focus-visible:outline-none focus-visible:after:opacity-100"
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- our own route, already small
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(src)}
            onError={() => setBroken(src)}
            className={cn(
              "size-full object-cover transition-[opacity,filter] duration-150 group-hover:brightness-110 motion-reduce:transition-none",
              loaded === src ? "opacity-100" : "opacity-0",
            )}
          />
        ) : (
          <span className="flex size-full items-center justify-center">
            <Placeholder className="size-7" aria-hidden="true" />
          </span>
        )}
        {file.kind === "video" ? (
          <span
            aria-hidden="true"
            className={cn(PILL, "top-1.5 right-1.5 flex items-center gap-1")}
          >
            <Play className="size-3 fill-current" />
            {file.durationMs ? durationText(file.durationMs) : null}
          </span>
        ) : null}
        <span
          aria-hidden="true"
          className={cn(PILL, "bottom-1.5 left-1.5 max-w-[calc(100%-0.75rem)] truncate")}
        >
          {bottom}
        </span>
      </button>
    </li>
  );
}
