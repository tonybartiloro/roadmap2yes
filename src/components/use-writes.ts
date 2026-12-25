"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import type { ActionFailure } from "@/features/decisions/types";

type Answer = { ok: true } | { ok: false; code: string; message: string };

/** A refusal that says what it is about: the couple may be looking at the other choice by now. */
export const named = (what: string, message: string): string =>
  `${what.charAt(0).toUpperCase()}${what.slice(1)}: ${message}`;

/**
 * The writes of Data e location: none is lost in silence. `what` names the thing, feminine
 * ("la scelta di «Villa Rosa»"). Neither call rejects, so no button stays busy.
 */
export function useWrites() {
  const router = useRouter();

  /** For the writes without a sheet: a refusal or a lost call is said in a message. */
  const run = useCallback(
    async <R extends Answer>(what: string, write: () => Promise<R>): Promise<boolean> => {
      const result = await attempt(write);
      if (result === "lost") {
        toast.error(lostMessage(what));
        readAgain(() => router.refresh());
        return false;
      }
      if (!result.ok) toast.error(named(what, (result as { message: string }).message));
      return result.ok;
    },
    [router],
  );

  /**
   * For the writes of a sheet or of a form, which shows the answer itself: the message is raised
   * here only when `watching` says nobody is there to read it.
   */
  const ask = useCallback(
    async <R extends Answer>(
      what: string,
      write: () => Promise<R>,
      watching: () => boolean,
    ): Promise<R | ActionFailure> => {
      const result = await attempt(write);
      if (result === "lost") {
        readAgain(() => router.refresh());
        const message = lostMessage(what);
        if (!watching()) toast.error(message);
        return { ok: false, code: "lost", message };
      }
      if (!result.ok && !watching()) {
        toast.error(named(what, (result as { message: string }).message));
      }
      return result;
    },
    [router],
  );

  return { run, ask };
}
