"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { restoreResponsesAction, setResponseAction } from "@/features/rsvp/actions";
import type { SetResponseOutcome } from "@/features/rsvp/data";
import { ResponseConflict } from "@/features/rsvp/ResponseConflict";
import { valuesOf, type ResponseDraft } from "@/features/rsvp/ResponseFields";
import type { ResponseRow, RestoreItem } from "@/features/rsvp/view";
import type { GuestView } from "./data";
import { fullName } from "./view";

interface Conflict {
  name: string;
  current: ResponseRow | null;
  mine: ResponseDraft;
  resolve: (force: boolean) => void;
}

/**
 * Reads the screen again, now or as soon as the connection is back: a reload while offline would
 * leave the app for the browser's error page.
 */
function readAgain(refresh: () => void) {
  if (navigator.onLine) refresh();
  else window.addEventListener("online", () => refresh(), { once: true });
}

/**
 * Writes one person's answer with the version check, and puts it back. On a conflict it asks with
 * `dialog` (to be rendered): "save mine" tries again, otherwise `onStale` and `message: null`.
 * Several writes can be at work: their conflicts are asked one after the other. A call that gets no
 * answer is never silent: `lost` is true and the message names the person.
 */
export function useSetResponse({
  onStale,
  named = false,
}: {
  onStale: () => void;
  /** The conflict dialog says whose answer it is (the column: another person may be shown). */
  named?: boolean;
}): {
  save: (
    guest: GuestView,
    draft: ResponseDraft,
    expected: string | null,
  ) => Promise<
    | { ok: true; outcome: SetResponseOutcome }
    | { ok: false; message: string | null; lost?: true }
  >;
  /** Resolves true when the old answer is back; every other outcome is said in a toast. */
  undo: (items: RestoreItem[], name: string) => Promise<boolean>;
  pending: boolean;
  dialog: ReactNode;
} {
  const router = useRouter();
  const [writing, setWriting] = useState(0);
  const [conflicts, setConflicts] = useState<readonly Conflict[]>([]);

  async function save(guest: GuestView, draft: ResponseDraft, expected: string | null) {
    const name = fullName(guest);
    let token = expected;
    for (;;) {
      let out: Awaited<ReturnType<typeof setResponseAction>>;
      setWriting((n) => n + 1);
      try {
        out = await setResponseAction({ guestId: guest.id, ...valuesOf(draft), expected: token });
      } catch {
        readAgain(() => router.refresh());
        return {
          ok: false as const,
          lost: true as const,
          message: `Non so se la presenza di ${name} è stata salvata. Controlla.`,
        };
      } finally {
        setWriting((n) => n - 1);
      }
      if (out.ok) return { ok: true as const, outcome: out.data };
      if (out.code === "conflict" && "current" in out) {
        // `ActionFailure` also has a string `code`, so the shape is stated here.
        const current = out.current as ResponseRow | null;
        let asked: Conflict | undefined;
        const force = await new Promise<boolean>((resolve) => {
          asked = { name, current, mine: draft, resolve };
          const entry = asked;
          setConflicts((all) => [...all, entry]);
        });
        setConflicts((all) => all.filter((c) => c !== asked));
        if (!force) {
          onStale();
          return { ok: false as const, message: null };
        }
        token = current?.updated_at ?? null;
        continue;
      }
      return { ok: false as const, message: out.message };
    }
  }

  async function undo(items: RestoreItem[], name: string) {
    let result: Awaited<ReturnType<typeof restoreResponsesAction>>;
    try {
      result = await restoreResponsesAction({ items });
    } catch {
      toast.error(`Non so se la presenza di ${name} è stata ripristinata. Controlla.`);
      readAgain(() => router.refresh());
      return false;
    }
    if (!result.ok) {
      toast.error(`Annulla non riuscito per ${name}. ${result.message}`);
      return false;
    }
    if (result.data.restored === 0 && result.data.left > 0) {
      toast.error(`La risposta di ${name} è cambiata nel frattempo: non l'ho ripristinata.`);
      router.refresh();
      return false;
    }
    toast(`Risposta di ${name} ripristinata.`);
    router.refresh();
    return true;
  }

  const [asking] = conflicts;
  const dialog = asking ? (
    <ResponseConflict
      current={asking.current}
      mine={asking.mine}
      {...(named ? { subject: `la presenza di ${asking.name}` } : {})}
      onForceSave={() => asking.resolve(true)}
      onCancel={() => asking.resolve(false)}
    />
  ) : null;

  return { save, undo, pending: writing > 0, dialog };
}
