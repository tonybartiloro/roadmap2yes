"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Done } from "./actions";

/**
 * One write of the page: busy while it runs, never lost in silence, and the usual notice when the other partner
 * changed something first (BR20). Returns true when it was done.
 */
export function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [conflict, setConflict] = useState<string | null>(null);

  function act(what: string, run: () => Promise<Done>, onDone?: () => void) {
    start(async () => {
      const result = await attempt(run);
      if (result === "lost") {
        toast.error(lostMessage(what));
        readAgain(() => router.refresh());
        return;
      }
      if (result.ok) return onDone?.();
      if (result.reason === "conflict") return setConflict(result.message);
      toast.error(result.message);
    });
  }

  const notice = (
    <AlertDialog
      open={conflict !== null}
      onOpenChange={(open) => {
        if (!open) {
          setConflict(null);
          router.refresh();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Non ho salvato</AlertDialogTitle>
          <AlertDialogDescription>{conflict}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction>Va bene</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { pending, act, notice };
}
