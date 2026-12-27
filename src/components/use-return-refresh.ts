"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { readAgain } from "./lost-write";

/**
 * Back to the app after it was in the background (another app, another tab, the phone locked): the screen is read
 * again, and `router.refresh()` also drops the pages kept for 30 s (`staleTimes`, next.config). The partner may
 * have changed something, and the session may have ended. `readAgain` waits until the app answers, so a phone
 * without signal keeps its screen.
 */
export function useReturnRefresh(): void {
  const router = useRouter();
  useEffect(() => {
    let away = document.visibilityState === "hidden";
    const back = () => readAgain(() => router.refresh());
    const onVisibility = () => {
      if (document.visibilityState === "hidden") away = true;
      else if (away) {
        away = false;
        back();
      }
    };
    // A page the browser kept whole and shows again ("indietro" from another site).
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) back();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);
}
