"use client";

import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type PointerEvent } from "react";

/** A pointer that only crosses the menu does not ask for anything. */
export const INTENT_DELAY_MS = 70;

/**
 * The next page is read, whole, when the person shows where they are going: a finger or button down, a pointer
 * resting on the entry, the keyboard focus. Never all the entries in advance. Home is read only when pressed: a
 * visit of the Home marks the news as seen (`record_seen`), so a pointer passing by must not count as one.
 */
export function useIntentPrefetch() {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (href: string) => {
    const read = () => {
      clearTimeout(timer.current);
      // "full": data included; it is kept as long as `staleTimes.static` says (30 s)
      router.prefetch(href, { kind: "full" as PrefetchKind });
    };
    const soon = () => {
      clearTimeout(timer.current);
      if (href !== "/") timer.current = setTimeout(read, INTENT_DELAY_MS);
    };
    const leave = () => clearTimeout(timer.current);
    return {
      onPointerDown: read,
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType === "mouse") soon();
      },
      onPointerLeave: leave,
      onFocus: soon,
      onBlur: leave,
    };
  };
}
