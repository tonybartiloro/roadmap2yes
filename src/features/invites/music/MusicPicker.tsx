"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { MUSIC, NO_MUSIC, isMusicId, musicName, type MusicId } from "@/domain/invites";
import { cn } from "@/lib/utils";
import { createSound, type Sound } from "./sound";

/** "Ascolta": one track at a time, without choosing it. */
function useListen() {
  const [heard, setHeard] = useState<MusicId | null>(null);
  const sound = useRef<Sound | null>(null);
  useEffect(
    () => () => {
      sound.current?.dispose();
      sound.current = null;
    },
    [],
  );
  function toggle(id: MusicId) {
    sound.current ??= createSound((state) => {
      if (state !== "playing") setHeard(null);
    });
    const again = heard === id;
    sound.current.stop();
    if (again) return;
    sound.current.load(id);
    sound.current.play();
    setHeard(id);
  }
  return { heard, toggle };
}

/**
 * The tracks as a list of choices, each with its button to listen to it. The name and the button stand on one line, all
 * at the same height, also where a narrow phone puts the detail on a second line; the line of the chosen one grows inwards, so
 * nothing moves.
 */
export function MusicPicker({
  labelledBy,
  value,
  onChange,
  disabled = false,
}: {
  labelledBy: string;
  value: MusicId | null;
  onChange: (next: MusicId | null) => void;
  /** Read only: listening stays possible. */
  disabled?: boolean;
}) {
  const id = useId();
  const { heard, toggle } = useListen();
  const row = (checked: boolean) =>
    cn(
      "has-[[role=radio]:focus-visible]:outline-ring flex min-h-14 min-w-0 items-center rounded-[14px] has-[[role=radio]:focus-visible]:outline-2 has-[[role=radio]:focus-visible]:outline-offset-4",
      checked ? "shadow-[inset_0_0_0_2px_var(--primary)]" : "shadow-[inset_0_0_0_1px_var(--input)]",
    );
  const label = cn(
    "flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 pl-3.5",
    disabled && "cursor-not-allowed",
  );
  return (
    <div className="@container">
      <RadioGroup
        aria-labelledby={labelledBy}
        value={value ?? "none"}
        onValueChange={(next) => onChange(isMusicId(next) ? next : null)}
        disabled={disabled}
        className="grid-cols-1 gap-2.5 @min-[36rem]:grid-cols-2"
        data-testid="music-picker"
      >
        <div className={cn(row(value === null), "@min-[36rem]:col-span-2")}>
          <label htmlFor={`${id}none`} className={cn(label, "pr-3.5")}>
            <RadioGroupItem id={`${id}none`} value="none" className="focus-visible:ring-0" />
            <span className="font-medium">{NO_MUSIC}</span>
          </label>
        </div>
        {MUSIC.map((track) => {
          const now = heard === track.id;
          return (
            <div key={track.id} className={row(value === track.id)}>
              <label htmlFor={`${id}${track.id}`} className={label}>
                <RadioGroupItem
                  id={`${id}${track.id}`}
                  value={track.id}
                  className="focus-visible:ring-0"
                />
                <span className="min-w-0 leading-5">
                  <span className="font-medium">{track.name}</span>
                  <span className="sr-only">, </span>{" "}
                  <span className="text-muted-foreground text-sm whitespace-nowrap">
                    {track.detail}
                  </span>
                </span>
              </label>
              <button
                type="button"
                aria-label={`${now ? "Ferma" : "Ascolta"} ${musicName(track.id)}`}
                onClick={() => toggle(track.id)}
                className="text-primary focus-visible:ring-ring hover:bg-muted mx-1 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
              >
                {now ? (
                  <Square aria-hidden className="size-4 fill-current" />
                ) : (
                  <Play aria-hidden className="size-5 fill-current" />
                )}
              </button>
            </div>
          );
        })}
      </RadioGroup>
    </div>
  );
}
