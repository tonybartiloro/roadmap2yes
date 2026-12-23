"use client";

import { useEffect, useState } from "react";

const MARK = "r2ySending";

/**
 * While emails leave (AC15): closing or reloading the page asks first, and "Indietro" stays here (`tried` goes true, to
 * say why). Links cannot be tapped: the dialog covers them. The screen stays on, where the browser can.
 */
export function useLeaveGuard(active: boolean): boolean {
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!active) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    // a second entry for the same page: "Indietro" takes that one away, and it is put back
    const push = () => window.history.pushState({ [MARK]: true }, "");
    const back = () => {
      push();
      setTried(true);
    };
    push();
    window.addEventListener("beforeunload", ask);
    window.addEventListener("popstate", back);

    let lock: WakeLockSentinel | null = null;
    let over = false;
    const awake = async () => {
      if (over || document.hidden || !("wakeLock" in navigator)) return;
      try {
        const mine = await navigator.wakeLock.request("screen");
        if (over) await mine.release();
        else lock = mine;
      } catch {
        // low battery or not allowed: it goes on anyway
      }
    };
    void awake();
    document.addEventListener("visibilitychange", awake);
    return () => {
      over = true;
      window.removeEventListener("beforeunload", ask);
      window.removeEventListener("popstate", back);
      document.removeEventListener("visibilitychange", awake);
      lock?.release().catch(() => {});
      setTried(false);
      // only if the page is still this one: after a real navigation the entry is not ours
      if ((window.history.state as Record<string, unknown> | null)?.[MARK]) window.history.back();
    };
  }, [active]);
  return tried;
}
