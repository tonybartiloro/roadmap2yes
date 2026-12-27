"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { readAgain } from "./lost-write";
import { setReadingAgain } from "./return-read";

const OPEN = '[role="dialog"], [role="alertdialog"]';
const CHOICES = 'select, [type="checkbox"], [type="radio"], [type="file"]';

/**
 * Back to the app after it was in the background (another app, another tab, the phone locked): the screen is read
 * again, and `router.refresh()` also drops the pages kept for 30 s (`staleTimes`, next.config). The partner may
 * have changed something, and the session may have ended. `readAgain` waits until the app answers, so a phone
 * without signal keeps its screen.
 *
 * Not while something is being changed: new values under it would replace what was typed, or let "Salva" write
 * over what the partner saved without asking, since the version would be the new one. It reads when that is over.
 *
 * Being changed = a sheet or dialog is open, or a field that was written in is still on screen with something not
 * saved. A form that knows it has nothing unsaved says so with `data-saved`; searches, and choices or files outside
 * a form (filters, or written as soon as made), never count.
 */
export function useReturnRefresh(): void {
  const router = useRouter();
  // pending until the page read again is on screen
  const [pending, startReading] = useTransition();
  useEffect(() => {
    if (!pending) setReadingAgain(false);
  }, [pending]);
  useEffect(() => () => setReadingAgain(false), []);
  useEffect(() => {
    const touched = new Set<Element>();
    const touch = (event: Event) => {
      const field = event.target;
      if (!(field instanceof Element) || field.matches('[type="search"]')) return;
      if (field.matches(CHOICES) && !field.closest("form")) return;
      touched.add(field);
    };
    // choices drawn as buttons send no "input"
    const choose = (event: Event) => {
      const choice = (event.target as Element).closest?.(
        "form [aria-checked], form [aria-pressed]",
      );
      if (choice) touched.add(choice);
    };
    const busy = () =>
      document.querySelector(OPEN) !== null ||
      [...touched].some((field) => field.isConnected && !field.closest("[data-saved]"));

    let waiting: MutationObserver | null = null;
    const stop = () => {
      waiting?.disconnect();
      waiting = null;
    };
    const later = () => {
      if (waiting) return;
      waiting = new MutationObserver(() => {
        if (busy()) return;
        stop();
        back();
      });
      waiting.observe(document.body, {
        childList: true,
        subtree: true,
        attributeFilter: ["data-saved"],
      });
    };
    const back = () => {
      if (busy()) return later();
      // asked again when the app answers: something may have been opened meanwhile
      readAgain(() => {
        if (busy()) return later();
        setReadingAgain(true);
        startReading(() => router.refresh());
      });
    };

    let away = document.visibilityState === "hidden";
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
    document.addEventListener("input", touch, true);
    document.addEventListener("change", touch, true);
    document.addEventListener("click", choose, true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      stop();
      document.removeEventListener("input", touch, true);
      document.removeEventListener("change", touch, true);
      document.removeEventListener("click", choose, true);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);
}
