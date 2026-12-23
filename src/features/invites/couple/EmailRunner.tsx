"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { LatestSent } from "@/domain/invites/sent";
import { sendInviteEmail } from "../email/client";
import { createGifRunner, type VideoRunner } from "../files/runner";
import { inviteFonts } from "../fonts";
import { prepareInviteAction } from "../send-actions";
import { emailBoardAction } from "./email-actions";
import type { EmailJob } from "./email-plan";
import { startEmailRun, type EmailRun, type RunOutcome, type RunState } from "./email-run";
import { KEEP_OPEN } from "./email-words";
import { useLeaveGuard } from "./use-leave-guard";

/** Resolves when the page is in view again; undefined when it is. */
function whenVisible(): Promise<void> | undefined {
  if (!document.hidden) return undefined;
  return new Promise((resolve) => {
    const look = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", look);
      resolve();
    };
    document.addEventListener("visibilitychange", look);
  });
}

/** One run at a time, with its animations; gone with the page, which stops it after the email that is leaving. */
export function useEmailRun(createRunner: typeof createGifRunner = createGifRunner) {
  const [state, setState] = useState<RunState | null>(null);
  const run = useRef<{ run: EmailRun; gifs: VideoRunner } | null>(null);
  useEffect(
    () => () => {
      run.current?.run.stop();
      run.current?.gifs.dispose();
      run.current = null;
    },
    [],
  );

  function start(jobs: readonly EmailJob[], latest: LatestSent, seen: (job: EmailJob) => string, onEnd: (state: RunState) => void) {
    const gifs = createRunner({ fonts: inviteFonts });
    const mine = startEmailRun(jobs, latest, {
      gifs,
      prepare: (linkId) => prepareInviteAction({ linkId }),
      seen,
      send: sendInviteEmail,
      ledger: async () => {
        const board = await emailBoardAction().catch(() => null);
        return board?.ok ? board.data.latest : null;
      },
      hold: whenVisible,
      now: () => new Date(),
    });
    run.current = { run: mine, gifs };
    setState(mine.state());
    const off = mine.subscribe(() => setState(mine.state()));
    void mine.over.then(() => {
      off();
      gifs.dispose();
      onEnd(mine.state());
    });
  }

  return { state, start, stop: () => run.current?.run.stop() };
}

/** "12 di 58 · Anna", the bar, "Interrompi" (design 3.4). `before`: done in the turns before this one. */
export function RunProgress({
  state,
  before,
  total,
  wantsOut,
  onStop,
}: {
  state: RunState;
  before: number;
  total: number;
  /** Somebody tried to close it. */
  wantsOut: boolean;
  onStop: () => void;
}) {
  const tried = useLeaveGuard(state.phase === "running");
  const done = before + state.done.size;
  const at = Math.min(done + 1, total);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-base font-medium [overflow-wrap:anywhere]" data-testid="run-at">
        {`${at} di ${total}${state.current ? ` · ${state.current.names}` : ""}`}
      </p>
      <Progress value={total === 0 ? 100 : (done / total) * 100} aria-label="Email mandate" />
      {/* said out loud every five, not at every email (design 6) */}
      <p role="status" className="sr-only">
        {done > 0 ? `${done - (done % 5)} di ${total}` : ""}
      </p>
      <p className="text-base">{state.paused ? "In pausa: torna su questa pagina e continuo." : KEEP_OPEN}</p>
      {tried || wantsOut ? (
        <p role="alert" className="text-base">
          Sto ancora mandando: tocca Interrompi prima di uscire.
        </p>
      ) : null}
      <Button type="button" variant="outline" className="min-h-12" disabled={state.stopping} onClick={onStop}>
        {state.stopping ? "Finisco questa e mi fermo…" : "Interrompi"}
      </Button>
    </div>
  );
}

export type DoneJob = Readonly<{ job: EmailJob; outcome: RunOutcome }>;

const GROUPS: readonly { kind: RunOutcome["kind"]; label: string }[] = [
  { kind: "failed", label: "Non partite" },
  { kind: "skipped", label: "Da controllare" },
  { kind: "uncertain", label: "Non sappiamo se sono partite" },
  { kind: "leaving", label: "Stavano partendo: guarda fra poco" },
  { kind: "already", label: "Già mandate" },
  { kind: "sent", label: "Partite" },
];

/** "Partite 12, non partite 2" and, one group at a time, who. */
export function RunSummary({ done }: { done: readonly DoneJob[] }) {
  const of = (kind: RunOutcome["kind"]) => done.filter((d) => d.outcome.kind === kind);
  const notSent = of("failed").length + of("skipped").length;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base font-medium" data-testid="run-summary">
        {`Partite ${of("sent").length}, non partite ${notSent}`}
      </p>
      {GROUPS.map(({ kind, label }) => {
        const list = of(kind);
        return list.length > 0 ? (
          <NameGroup
            key={kind}
            label={label}
            entries={list.map(({ job, outcome }) => ({
              key: job.key,
              text: "text" in outcome ? `${job.names}: ${outcome.text}` : job.names,
            }))}
          />
        ) : null;
      })}
    </div>
  );
}

/** "Senza indirizzo (3)": the number first, the names on a tap. */
export function NameGroup({ label, entries }: { label: string; entries: readonly { key: string; text: string }[] }) {
  return (
    <details className="border-border rounded-md border">
      <summary className="focus-visible:ring-ring flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-base focus-visible:ring-2 focus-visible:outline-none">
        <span className="min-w-0">{`${label} (${entries.length})`}</span>
        <span aria-hidden className="text-muted-foreground text-sm">
          Vedi chi
        </span>
      </summary>
      <ul className="flex flex-col gap-1 px-3 pb-3 text-base">
        {entries.map(({ key, text }) => (
          <li key={key} className="[overflow-wrap:anywhere]">
            {text}
          </li>
        ))}
      </ul>
    </details>
  );
}
