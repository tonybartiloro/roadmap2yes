"use client";

import { useEffect } from "react";
import { seenAction } from "./settings/actions";
import { closeShownAlerts, currentSubscription } from "./subscription";

/** Back to the app after this long counts as opening it again. */
const AGAIN_MS = 60_000;

/**
 * Opening the app starts the count of new answers again (FEAT-2026-039). Only for who has a device with alerts.
 */
export function AlertsSeen() {
  useEffect(() => {
    let last = 0;
    const seen = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < AGAIN_MS) return;
      last = Date.now();
      void (async () => {
        const subscription = await currentSubscription();
        await closeShownAlerts();
        await seenAction(subscription?.endpoint ?? null).catch(() => null);
      })();
    };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);
  return null;
}
