"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Set after the first time the Home has been shown in this tab; effects never run on the server. */
let shown = false;

/** The blocks rise by 8 px, once per session (design §7); never with reduced motion. */
export function Rise({ className, children }: { className: string; children: ReactNode }) {
  const [play] = useState(() => !shown);
  useEffect(() => {
    shown = true;
  }, []);
  return (
    <div
      data-wide=""
      data-first={play ? "" : undefined}
      className={`${className} ${play ? "motion-safe:*:animate-in motion-safe:*:fade-in motion-safe:*:slide-in-from-bottom-2 *:duration-500" : ""}`}
    >
      {children}
    </div>
  );
}
