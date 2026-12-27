"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { copyState, DAY_PATH } from "./device-copy";

/**
 * "Apri la pagina del giorno", only where this phone has the copy (no network, service paused). A plain link on
 * purpose: `/giorno` is always a whole page load, which the service worker can answer.
 */
export function OpenDayLink({ className }: { className?: string }) {
  const [there, setThere] = useState(false);
  useEffect(() => {
    void copyState().then(({ on }) => setThere(on));
  }, []);
  if (!there) return null;
  return (
    <a
      href={DAY_PATH}
      className={cn("text-primary font-semibold underline underline-offset-4", className)}
    >
      Apri la pagina del giorno
    </a>
  );
}
