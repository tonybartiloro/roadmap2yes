"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw, Send } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { previewEmailTextAction, sendTestEmailAction } from "./actions";
import { callEmailTextAction } from "./client";
import { ERROR_COPY, PREVIEW_COPY, entryOfKind, fieldNames } from "./copy";
import type { Draft, InvalidField, PreviewKind, PreviewResult } from "./types";

const MIN_HEIGHT = 320;

type Good = { subject: string; html: string; invalid: InvalidField[] };
type Status = "loading" | "ok" | "error" | "session";

export type EmailPreviewProps = {
  kind: PreviewKind;
  /** The form's draft (editable emails). Absent: the default texts and the sample data only. */
  getDraft?: () => Draft;
  /** Every answer, so the form can show the field errors under the fields. */
  onResult?: (result: PreviewResult) => void;
  /** Shown as "Vai ai campi" when a field was not valid; the form opens its tab and focuses the first one. */
  onGoToFields?: () => void;
  /** The emails are on: "Mandami una prova" works. Off: a line says when it will. */
  emailEnabled?: boolean;
};

type TestState = { sending: boolean; message: string | null; failed: boolean };
const TEST_IDLE: TestState = { sending: false, message: null, failed: false };

/** The "Accesso" word of the session text becomes a link that opens in a new tab. */
function SessionText() {
  const marker = `«${PREVIEW_COPY.sessionLink}»`;
  const at = PREVIEW_COPY.session.indexOf(marker);
  const link = (
    <a
      href="/accesso"
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline underline-offset-4"
    >
      {PREVIEW_COPY.sessionLink}
      <span className="sr-only"> {PREVIEW_COPY.newTab}</span>
    </a>
  );
  if (at < 0) {
    return (
      <>
        {PREVIEW_COPY.session} {link}
      </>
    );
  }
  return (
    <>
      {PREVIEW_COPY.session.slice(0, at)}«{link}»{PREVIEW_COPY.session.slice(at + marker.length)}
    </>
  );
}

/**
 * The sample email in a sandboxed iframe (AC4, B11): no script, no `href` (the server strips them), same-origin
 * only so the height can follow the content (no second scroll). Loaded when it opens and on "Aggiorna anteprima".
 */
export function EmailPreview({
  kind,
  getDraft,
  onResult,
  onGoToFields,
  emailEnabled = false,
}: EmailPreviewProps) {
  const [test, setTest] = useState<TestState>(TEST_IDLE);
  const [status, setStatus] = useState<Status>("loading");
  const [good, setGood] = useState<Good | null>(null);
  const [height, setHeight] = useState(MIN_HEIGHT);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const loadRef = useRef(0);
  const live = useRef({ getDraft, onResult });
  useEffect(() => {
    live.current = { getDraft, onResult };
  });

  /** The request itself; the caller has already put the state in "loading" (the first load starts that way). */
  const load = useCallback(async () => {
    const id = ++loadRef.current;
    const draft = live.current.getDraft?.();
    const call = await callEmailTextAction(() =>
      previewEmailTextAction(draft ? { kind, draft } : { kind }),
    );
    if (id !== loadRef.current) return;
    const result: PreviewResult = call.ok
      ? call.result
      : { ok: false, reason: call.reason === "session" ? "session" : "error" };
    if (result.ok) {
      setGood({ subject: result.subject, html: result.html, invalid: result.invalid });
      setStatus("ok");
    } else {
      setStatus(result.reason);
    }
    live.current.onResult?.(result);
  }, [kind]);

  useEffect(() => {
    void load();
    return () => {
      loadRef.current += 1;
    };
  }, [load]);

  const refresh = () => {
    setStatus("loading");
    void load();
  };

  /** Sends what the form holds now, to the signed-in person's own address (the server decides it). */
  const sendTest = async () => {
    if (test.sending) return;
    setTest({ ...TEST_IDLE, sending: true });
    const draft = live.current.getDraft?.();
    const call = await callEmailTextAction(() =>
      sendTestEmailAction(draft ? { kind, draft } : { kind }),
    );
    if (call.ok && call.result.ok) {
      const { to, invalid } = call.result;
      const defaults =
        invalid.length > 0
          ? ` ${PREVIEW_COPY.testUsedDefaults(fieldNames(invalid.map((item) => item.field)))}`
          : "";
      setTest({ sending: false, message: PREVIEW_COPY.sentTest(to) + defaults, failed: false });
      return;
    }
    const reason = !call.ok ? call.reason : call.result.ok ? "error" : call.result.reason;
    const message =
      reason === "session"
        ? ERROR_COPY.session
        : reason === "network"
          ? ERROR_COPY.network
          : reason === "forbidden"
            ? ERROR_COPY.forbidden
            : reason === "off"
              ? PREVIEW_COPY.sendTestOff
              : PREVIEW_COPY.sendTestFailed;
    setTest({ sending: false, message, failed: true });
  };

  const html = good?.html;
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !html) return;
    let observer: ResizeObserver | null = null;
    const measure = () => {
      const root = frame.contentDocument?.documentElement;
      if (root) setHeight(Math.max(MIN_HEIGHT, Math.ceil(root.getBoundingClientRect().height)));
    };
    const attach = () => {
      observer?.disconnect();
      const root = frame.contentDocument?.documentElement;
      if (!root) return;
      measure();
      if (typeof ResizeObserver === "undefined") return;
      observer = new ResizeObserver(measure);
      observer.observe(root);
    };
    frame.addEventListener("load", attach);
    if (frame.contentDocument?.readyState === "complete") attach();
    return () => {
      frame.removeEventListener("load", attach);
      observer?.disconnect();
    };
  }, [html]);

  const loading = status === "loading";
  const name = entryOfKind(kind).name;
  const failed = status === "error" || status === "session";
  const usedDefaults = good && status === "ok" ? good.invalid : [];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {good ? (
        <p className="min-w-0 break-words">
          <span className="font-semibold">{PREVIEW_COPY.subjectLabel}</span> {good.subject}
        </p>
      ) : null}
      <p className="text-muted-foreground text-sm">{PREVIEW_COPY.sampleNote}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          aria-disabled={loading}
          onClick={() => {
            if (!loading) refresh();
          }}
        >
          {loading ? (
            <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" />
          ) : (
            <RefreshCw aria-hidden />
          )}
          {PREVIEW_COPY.refresh}
        </Button>
        {emailEnabled ? (
          <Button
            type="button"
            variant="outline"
            aria-disabled={test.sending}
            onClick={() => void sendTest()}
          >
            {test.sending ? (
              <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" />
            ) : (
              <Send aria-hidden />
            )}
            {test.sending ? PREVIEW_COPY.sendingTest : PREVIEW_COPY.sendTest}
          </Button>
        ) : null}
      </div>
      {emailEnabled ? (
        <div role="status" data-testid="send-test-outcome">
          {test.message ? (
            <Alert role="presentation" variant={test.failed ? "destructive" : "success"}>
              <AlertDescription className="break-words">{test.message}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{PREVIEW_COPY.sendTestOff}</p>
      )}
      <div role="status" className="text-muted-foreground text-sm">
        {loading ? PREVIEW_COPY.loading : status === "ok" ? PREVIEW_COPY.updated : null}
      </div>
      {status === "session" ? (
        <Alert variant="warning">
          <AlertDescription>
            <SessionText />
          </AlertDescription>
        </Alert>
      ) : null}
      {status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{PREVIEW_COPY.error}</AlertDescription>
        </Alert>
      ) : null}
      {usedDefaults.length > 0 ? (
        <Alert variant="warning" role="status">
          <AlertDescription className="flex flex-col items-start gap-2">
            <span>
              {PREVIEW_COPY.usedDefaults(fieldNames(usedDefaults.map((item) => item.field)))}
            </span>
            {onGoToFields ? (
              <Button type="button" variant="link" className="h-auto p-0" onClick={onGoToFields}>
                {PREVIEW_COPY.goToFields}
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {failed && good ? <p className="text-sm font-semibold">{PREVIEW_COPY.previous}</p> : null}
      {good ? (
        <iframe
          ref={frameRef}
          title={PREVIEW_COPY.iframeTitle(name)}
          srcDoc={good.html}
          sandbox="allow-same-origin"
          aria-busy={loading}
          className="bg-surface shadow-card w-full rounded-lg border"
          style={{ height }}
        />
      ) : loading ? (
        <div
          aria-hidden
          className="bg-muted min-h-80 w-full animate-pulse rounded-lg border motion-reduce:animate-none"
        />
      ) : null}
    </div>
  );
}
