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

const RESTORE_LEFT = "La risposta è cambiata nel frattempo: non l'ho ripristinata.";

/**
 * Writes one person's answer with the version check, and puts it back. On a conflict it asks with
 * `dialog` (to be rendered): "save mine" tries again, otherwise `onStale` and `message: null`.
 */
export function useSetResponse({ onStale }: { onStale: () => void }): {
  save: (
    guest: GuestView,
    draft: ResponseDraft,
    expected: string | null,
  ) => Promise<{ ok: true; outcome: SetResponseOutcome } | { ok: false; message: string | null }>;
  undo: (items: RestoreItem[], name: string) => Promise<void>;
  pending: boolean;
  dialog: ReactNode;
} {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState<{
    current: ResponseRow | null;
    mine: ResponseDraft;
    resolve: (force: boolean) => void;
  } | null>(null);

  async function save(guest: GuestView, draft: ResponseDraft, expected: string | null) {
    let token = expected;
    setPending(true);
    for (;;) {
      const out = await setResponseAction({
        guestId: guest.id,
        ...valuesOf(draft),
        expected: token,
      });
      if (out.ok) {
        setPending(false);
        return { ok: true as const, outcome: out.data };
      }
      if (out.code === "conflict" && "current" in out) {
        // `ActionFailure` also has a string `code`, so the shape is stated here.
        const current = out.current as ResponseRow | null;
        setPending(false);
        const force = await new Promise<boolean>((resolve) =>
          setConflict({ current, mine: draft, resolve }),
        );
        setConflict(null);
        if (!force) {
          onStale();
          return { ok: false as const, message: null };
        }
        setPending(true);
        token = current?.updated_at ?? null;
        continue;
      }
      setPending(false);
      return { ok: false as const, message: out.message };
    }
  }

  async function undo(items: RestoreItem[], name: string) {
    const result = await restoreResponsesAction({ items });
    if (!result.ok) return void toast.error(result.message);
    if (result.data.restored === 0 && result.data.left > 0) return void toast.error(RESTORE_LEFT);
    toast(`Risposta di ${name} ripristinata.`);
    router.refresh();
  }

  const dialog = conflict ? (
    <ResponseConflict
      current={conflict.current}
      mine={conflict.mine}
      onForceSave={() => conflict.resolve(true)}
      onCancel={() => conflict.resolve(false)}
    />
  ) : null;

  return { save, undo, pending, dialog };
}
