"use client";

import { useEffect, useReducer, useState } from "react";
import { useWide } from "@/components/SideColumn";

const dialogOpen = () => document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;

/**
 * `useWide`, held while a sheet or a dialog is open: crossing 1024 px (a tablet turned) would
 * unmount it and lose what was typed. It follows the window again once the dialog is closed.
 */
export function useSteadyWide(): boolean {
  const wide = useWide();
  const [held, setHeld] = useState(wide);
  const [, retry] = useReducer((n: number) => n + 1, 0);
  const busy = held !== wide && dialogOpen();
  if (held !== wide && !busy) setHeld(wide);

  useEffect(() => {
    if (!busy) return;
    const observer = new MutationObserver(() => {
      if (!dialogOpen()) retry();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [busy]);

  return busy ? held : wide;
}
