"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { setTaskStatusAction } from "@/features/timeline/actions";
import { COPY } from "./copy";

type Step = Readonly<{ id: string; version: number }>;

/**
 * "Hai finito? Segna la tappa come fatta" (AC11), with "Annulla". `step` = still to do, or null; `sent`: at least one
 * send. Sending never completes it by itself.
 */
export function StepProposal({
  step,
  sent,
  onChanged,
}: {
  step: Step | null;
  sent: boolean;
  onChanged: () => void;
}) {
  /** Completed from here: what "Annulla" reopens. */
  const [done, setDone] = useState<Step | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; failed?: true } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // the button tapped goes away: the focus goes to what it did, once that is drawn
  const focusStatus = useRef(false);
  useEffect(() => {
    if (!focusStatus.current) return;
    focusStatus.current = false;
    status.current?.focus();
  });

  async function set(target: Step, value: boolean) {
    setBusy(true);
    setNote(null);
    const result = await setTaskStatusAction({
      id: target.id,
      expectedVersion: target.version,
      done: value,
      ...(value ? {} : { undo: true }),
    }).catch(() => null);
    setBusy(false);
    if (result?.ok) {
      focusStatus.current = true;
      setDone(value ? { id: target.id, version: result.data.version } : null);
      setNote({ text: value ? COPY.stepDone : COPY.stepOpen });
      onChanged();
    } else if (result && (result.conflict || result.code === "not_found")) {
      focusStatus.current = true;
      setDone(null);
      setNote({ text: COPY.stepChanged });
      onChanged();
    } else {
      setNote({ text: COPY.stepFailed, failed: true });
    }
  }

  const offer = !done && step !== null && sent;
  return (
    <div className="flex flex-col items-start gap-2 empty:hidden" data-testid="std-step">
      <p
        ref={status}
        tabIndex={-1}
        role={note?.failed ? "alert" : "status"}
        className="text-base outline-none empty:hidden"
      >
        {note?.text ?? ""}
      </p>
      {done ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => void set(done, false)}
        >
          {busy ? "Un attimo…" : "Annulla"}
        </Button>
      ) : null}
      {offer ? (
        <>
          <p className="text-base font-medium">Hai finito?</p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={() => void set(step, true)}
          >
            {busy ? "Un attimo…" : COPY.stepAction}
          </Button>
        </>
      ) : null}
    </div>
  );
}
