"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, Circle, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/components/use-hydrated";
import { OPTION_CARD } from "@/features/settings/card";
import { cn } from "@/lib/utils";
import {
  arrivedCheck,
  failCheck,
  openCheckRead,
  relayCheck,
  startCheck,
  verifyCheck,
} from "./actions";
import {
  checkPath,
  CODE_LETTER,
  codeStep,
  guidePath,
  SERVICE_NAME,
  TEST_BYTES,
  type CheckKind,
} from "./codes";
import { FailureBox, WarningBox, WRAP } from "./parts";
import { putPart, sha256Hex, testBytes } from "./send";
import { RELAY_WARNING } from "./ServicesCard";

type Status = "todo" | "running" | "ok" | "failed";
type Outcome =
  | { kind: "running" }
  | { kind: "nothing" }
  | { kind: "done"; way: "direct" | "relay"; notice?: "misura" | undefined }
  | { kind: "failed"; code: string };

function s3Steps(keys: string): [number, string][] {
  return [
    [1, keys],
    [3, "Lo spazio privato per le foto"],
    [4, "Lo spazio libero"],
    [5, "Il browser manda un file di prova, in due parti"],
    [6, "Riletto, anche dal browser: è identico"],
    [7, "Cancellato davvero"],
  ];
}

const STEPS: Record<CheckKind, [number, string][]> = {
  drive: [
    [1, "Il consenso di Google"],
    [2, "Google Drive API attiva"],
    [3, "La cartella per le foto"],
    [4, "Lo spazio libero"],
    [5, "Il browser manda un file di prova, in due parti"],
    [6, "Riletto: è identico"],
    [7, "Cancellato davvero"],
  ],
  r2: s3Steps("Le chiavi di Cloudflare"),
  b2: s3Steps("La chiave di Backblaze"),
};

const WORD: Record<Status, string> = {
  todo: "Da fare",
  running: "In corso…",
  ok: "Riuscito",
  failed: "Non riuscito",
};

const ICON: Record<Status, typeof Check> = { todo: Circle, running: Loader2, ok: Check, failed: X };

function Row({ label, status }: { label: string; status: Status }) {
  const Icon = ICON[status];
  return (
    <li className="border-border flex items-center gap-3 border-b py-3 last:border-b-0">
      <span className="bg-muted inline-flex size-8 shrink-0 items-center justify-center rounded-full">
        <Icon
          aria-hidden
          className={cn(
            "size-4",
            status === "ok" && "text-success",
            status === "failed" && "text-destructive",
            status === "running" && "motion-safe:animate-spin",
          )}
        />
      </span>
      <span className="min-w-0 flex-1">{label}</span>
      <span
        className={cn(
          "shrink-0 text-sm font-semibold",
          status === "todo" && "text-muted-foreground",
          status === "failed" && "text-destructive",
        )}
      >
        {WORD[status]}
      </span>
    </li>
  );
}

const CSP_FLAG = "r2y-prova-csp";

/**
 * The connection check as the couple sees it: one line per step, step 5 sent from this browser. A full document
 * (own content policy): every retry reloads it.
 */
export function CheckRunner({ kind, returned }: { kind: CheckKind; returned: string | null }) {
  const hydrated = useHydrated();
  const [step, setStep] = useState(1);
  const [relaying, setRelaying] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(
    returned ? { kind: "failed", code: returned } : { kind: "running" },
  );
  const started = useRef(false);

  useEffect(() => {
    if (returned || started.current) return;
    started.current = true;
    void run(kind, { setStep, setRelaying, setOutcome });
  }, [kind, returned]);

  const failedAt = outcome.kind === "failed" ? (codeStep(outcome.code) ?? step) : null;
  const status = (n: number): Status => {
    if (outcome.kind === "done") return "ok";
    if (outcome.kind === "nothing") return "todo";
    if (failedAt !== null) return n < failedAt ? "ok" : n === failedAt ? "failed" : "todo";
    return n < step ? "ok" : n === step ? "running" : "todo";
  };
  const name = SERVICE_NAME[kind];
  const again = () => window.location.assign(checkPath(kind));

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {outcome.kind === "nothing" ? (
        <div className={OPTION_CARD}>
          <p>
            Non c’è ancora niente da provare: prima vanno incollati i codici di {name}, seguendo la
            guida.
          </p>
          <Button asChild className={`${WRAP} sm:self-start`}>
            <Link href={guidePath(kind)}>Apri la guida</Link>
          </Button>
        </div>
      ) : null}
      {outcome.kind === "running" ? (
        <p className="font-semibold">Sto provando: tenete aperta questa pagina, dura un minuto.</p>
      ) : null}
      {outcome.kind === "done" ? (
        <div className={OPTION_CARD} data-testid="check-done">
          <h2 className="text-section">{name}: collegato</h2>
          <p>Il file di prova è partito, è tornato identico ed è stato cancellato.</p>
          {outcome.way === "relay" ? (
            <WarningBox>
              <p>{RELAY_WARNING}</p>
            </WarningBox>
          ) : null}
          {outcome.notice === "misura" ? (
            <p className="text-muted-foreground text-sm">
              Una nota, non c’è niente da fare: Cloudflare accetta anche un pezzo di misura diversa
              da quella annunciata. Le misure di ogni file le controlliamo noi.
            </p>
          ) : null}
          <p>Adesso, se non l’avete già fatto, accendete la raccolta.</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button asChild className={WRAP}>
              <a href="/altro/foto-ospiti">Torna a Foto degli ospiti</a>
            </Button>
            {outcome.way === "relay" ? (
              <Button type="button" variant="outline" className={WRAP} onClick={again}>
                Riprova l’invio diretto
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {outcome.kind === "failed" ? (
        <FailureBox code={outcome.code}>
          {failedAt !== 1 ? (
            <Button type="button" className={WRAP} disabled={!hydrated} onClick={again}>
              Riprova
            </Button>
          ) : null}
          <Button asChild variant="outline" className={WRAP}>
            <a href={guidePath(kind)}>Torna alla guida</a>
          </Button>
        </FailureBox>
      ) : null}

      <div className={OPTION_CARD}>
        <ol aria-live="polite" aria-label={`La prova di ${name}`}>
          {STEPS[kind].map(([n, label]) => (
            <Row
              key={n}
              label={
                n === 5 && (relaying || (outcome.kind === "done" && outcome.way === "relay"))
                  ? "Il file di prova, in due parti, passando dal nostro spazio"
                  : label
              }
              status={status(n)}
            />
          ))}
        </ol>
      </div>
    </div>
  );
}

type Screen = {
  setStep: (step: number) => void;
  setRelaying: (on: boolean) => void;
  setOutcome: (outcome: Outcome) => void;
};

/** Sends the file's parts; returns null, or the code of what went wrong. */
async function sendParts(
  kind: CheckKind,
  sending: Extract<Awaited<ReturnType<typeof relayCheck>>, { ok: true }>,
  data: Uint8Array<ArrayBuffer>,
): Promise<string | null> {
  const code = (detail: string | number) => `${CODE_LETTER[kind]}5-${detail}`;
  const policy = watchPolicy();
  try {
    for (const [index, send] of sending.sends.entries()) {
      const relay = send.url === "";
      const answer = await putPart(
        relay ? `/altro/foto-ospiti/prova/pezzo?da=${send.from}` : send.url,
        relay ? { "x-r2y-ticket": sending.ticket } : send.headers,
        data.subarray(send.from, send.to),
      );
      if (policy.blocked()) return code("CSP");
      const went = (answer.status >= 200 && answer.status < 300) || answer.status === 308;
      if (!went) {
        if (relay) {
          try {
            const said = (JSON.parse(answer.text) as { code?: unknown }).code;
            if (typeof said === "string") return said;
          } catch {
            // Not our answer: the status says it.
          }
        }
        if (answer.status !== 0) return code(answer.status);
        // Nothing came back: if our server answers, it is the service that did not let the browser in.
        try {
          await arrivedCheck(kind, sending.ticket);
          return code(relay ? "RETE" : "CORS");
        } catch {
          return code("RETE");
        }
      }
      // Asking in between what arrived, as a phone does when it resumes.
      if (index === 0 && sending.sends.length > 1) {
        const arrived = await arrivedCheck(kind, sending.ticket);
        if (!arrived.ok) return arrived.code;
        if (arrived.received !== send.to) return code("INCOMPLETO");
      }
    }
    return null;
  } finally {
    policy.stop();
  }
}

/** Whether our own content policy stopped a request: never the service's fault. */
function watchPolicy() {
  let blocked = false;
  const violation = (event: SecurityPolicyViolationEvent) => {
    if (event.effectiveDirective.startsWith("connect")) blocked = true;
  };
  document.addEventListener("securitypolicyviolation", violation);
  return {
    blocked: () => blocked,
    stop: () => document.removeEventListener("securitypolicyviolation", violation),
  };
}

/**
 * Step 6 from this browser (Backblaze and Cloudflare): the test file is read back with a signed address. An expired
 * or refused address looks like a network fault, so a new one is asked once before saying so. null = identical.
 */
async function readBack(
  kind: CheckKind,
  ticket: string,
  hash: string,
): Promise<{ code: string; fromBrowser: boolean } | null> {
  const code = (detail: string | number) => ({
    code: `${CODE_LETTER[kind]}6-${detail}`,
    fromBrowser: true,
  });
  const policy = watchPolicy();
  try {
    for (let attempt = 0; ; attempt++) {
      const opened = await openCheckRead(kind, ticket);
      // Already noted by the server.
      if (!opened.ok) return { code: opened.code, fromBrowser: false };
      try {
        const answer = await fetch(opened.url, { cache: "no-store", credentials: "omit" });
        if (answer.ok) {
          const bytes = new Uint8Array(await answer.arrayBuffer());
          return (await sha256Hex(bytes)) === hash ? null : code("HASH");
        }
        if (attempt > 0) return code(answer.status);
      } catch {
        if (policy.blocked()) return code("CSP");
        // Our server just answered: with a network, it is the service that does not let the browser in.
        if (attempt > 0) return code(navigator.onLine ? "CORS" : "RETE");
      }
    }
  } finally {
    policy.stop();
  }
}

async function run(kind: CheckKind, screen: Screen): Promise<void> {
  let step = 1;
  let ticket: string | null = null;
  const at = (n: number) => screen.setStep((step = n));
  const fail = async (code: string, fromBrowser = false) => {
    if (fromBrowser) await failCheck(kind, ticket, code).catch(() => undefined);
    screen.setOutcome({ kind: "failed", code });
  };
  try {
    const started = await startCheck(kind);
    if (!started.ok) {
      return started.code === "nothing"
        ? screen.setOutcome({ kind: "nothing" })
        : await fail(started.code);
    }
    at(5);
    const data = testBytes(TEST_BYTES);
    const hash = await sha256Hex(data);
    let sending: Extract<typeof started, { ok: true }> = started;
    ticket = sending.ticket;
    screen.setRelaying(sending.way === "relay");
    let trouble = await sendParts(kind, sending, data);

    // A CSP block is ours, never the service's: the page reloads once, in case it came with another policy.
    if (trouble?.endsWith("-CSP")) {
      if (!sessionStorage.getItem(CSP_FLAG)) {
        sessionStorage.setItem(CSP_FLAG, "1");
        window.location.reload();
        return;
      }
      return await fail(trouble, true);
    }
    // Google Drive: straight from the browser did not work, so the same file goes through our server.
    if (trouble && kind === "drive" && sending.way === "direct") {
      screen.setRelaying(true);
      const relayed = await relayCheck(kind, sending.ticket);
      if (!relayed.ok) return await fail(relayed.code);
      sending = relayed;
      ticket = sending.ticket;
      trouble = await sendParts(kind, sending, data);
    }
    if (trouble) return await fail(trouble, true);

    at(6);
    if (kind !== "drive") {
      const unread = await readBack(kind, sending.ticket, hash);
      if (unread) return await fail(unread.code, unread.fromBrowser);
    }
    const checked = await verifyCheck(kind, sending.ticket, hash);
    if (!checked.ok) return await fail(checked.code);
    sessionStorage.removeItem(CSP_FLAG);
    screen.setOutcome({ kind: "done", way: checked.way, notice: checked.notice });
  } catch {
    // Our server did not answer.
    await fail(`${CODE_LETTER[kind]}${step}-RETE`);
  }
}
