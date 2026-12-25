"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { OPTION_CARD } from "@/features/settings/card";
import { serviceAction } from "./actions";
import { answered, useReread } from "@/features/invitations/answered";
import { lostMessage } from "@/components/lost-write";
import { COPY, SERVICE_LABEL, runningFrom } from "./copy";
import { ConflictNotice } from "./ServiceDialogs";
import { ServicePanel } from "./ServicePanel";
import { IDLE, SERVICES, type ServiceName, type ServicePageSnapshot } from "./types";

type AppSnapshot = Extract<ServicePageSnapshot, { kind: "app" }>;

function Message({ children, testId }: { children: string; testId?: string }) {
  return (
    <p className={OPTION_CARD} data-testid={testId}>
      {children}
    </p>
  );
}

/** The page: state in words, the choice of service, its fields and actions, and what each answer says. */
export function EmailServiceView({ snapshot }: { snapshot: ServicePageSnapshot }) {
  if (snapshot.kind === "no_access") {
    return (
      <div className={OPTION_CARD} data-testid="service-no-access">
        <h2 className="text-section">{COPY.inviteOnlyTitle}</h2>
        <p className="text-muted-foreground">{COPY.inviteOnlyBody}</p>
      </div>
    );
  }
  if (snapshot.kind === "managed")
    return <Message testId="service-managed">{COPY.managed}</Message>;
  if (snapshot.kind === "unknown")
    return <Message testId="service-unknown">{COPY.unknown}</Message>;
  return <AppView snapshot={snapshot} />;
}

function statusText(snapshot: AppSnapshot): string {
  const { active, problem } = snapshot;
  if (active && problem === "refused") {
    if (active === "gmail") return COPY.refusedGmail;
    // The same words as the test: a refused domain is not "the key".
    return snapshot.rows.resend?.failedCode === "resend_http_403"
      ? COPY.refusedResendDomain
      : COPY.refusedResend;
  }
  if (active && problem === "unreadable")
    return active === "gmail" ? COPY.unreadable : COPY.unreadableKey;
  if (active)
    return runningFrom(active, snapshot.fromAddress ?? snapshot.rows[active]?.address ?? null);
  return COPY.off;
}

function AppView({ snapshot }: { snapshot: AppSnapshot }) {
  const router = useRouter();
  const reread = useReread();
  const [state, dispatch, pending] = useActionState(
    answered(
      serviceAction,
      {
        status: "error",
        kind: "other",
        message: lostMessage("la modifica al servizio email"),
      },
      reread,
    ),
    IDLE,
  );
  const [selected, setSelected] = useState<ServiceName>(snapshot.active ?? "gmail");
  const [dismissed, setDismissed] = useState<unknown>(null);
  const intentRef = useRef<HTMLInputElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const [lastIntent, setLastIntent] = useState("test");
  const row = snapshot.rows[selected];
  const broken = snapshot.problem !== null;

  function fire(intent: "activate" | "deactivate" | "clear", service: ServiceName) {
    const data = new FormData();
    data.set("intent", intent);
    data.set("service", service);
    data.set("version", String(snapshot.rows[service]?.version ?? ""));
    data.set("expectedActive", snapshot.active ?? "");
    data.set("address", snapshot.rows[service]?.address ?? "");
    setLastIntent(intent);
    startTransition(() => dispatch(data));
  }

  // A new answer or a running test scrolls the answer into view (a phone shows the buttons far below it).
  useEffect(() => {
    if (pending || state.status !== "idle") {
      answerRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [pending, state]);

  const conflict = state.status === "error" && state.kind === "conflict" && dismissed !== state;
  const closeConflict = () => {
    setDismissed(state);
    router.refresh();
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p
        className="font-semibold"
        data-testid="service-status"
        {...(broken ? { role: "alert" as const } : { "aria-live": "polite" as const })}
      >
        {statusText(snapshot)}
      </p>
      {!snapshot.canWrite ? <p className="text-muted-foreground">{COPY.readOnly}</p> : null}

      {/* The answer sits right under the status, in view: on a phone the buttons are far below. */}
      <div ref={answerRef} className="flex scroll-mt-4 flex-col gap-3 empty:hidden">
        {pending ? (
          <p role="status" data-testid="service-working">
            {lastIntent === "test" ? COPY.testing : COPY.working}
          </p>
        ) : null}
        {/* Switching on or off is already said by the status line: no second announcement. */}
        {!pending && state.status === "ok" && state.kind !== "on" && state.kind !== "off" ? (
          <Alert variant="success" role="status" data-testid="service-ok">
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        ) : null}
        {!pending && state.status === "error" && state.kind !== "conflict" && !state.field ? (
          <Alert variant="destructive" role="alert" data-testid="service-error">
            <AlertDescription>
              {state.message}
              {state.kind === "test_failed" ? ` ${COPY.stays}` : ""}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <div className={OPTION_CARD}>
        <fieldset className="flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-2 font-semibold">{COPY.choose}</legend>
          <RadioGroup
            value={selected}
            onValueChange={(next) => setSelected(next as ServiceName)}
            aria-label={COPY.choose}
            className="grid gap-2 sm:grid-cols-2"
          >
            {SERVICES.map((name) => (
              <div
                key={name}
                className="border-input flex min-h-11 items-center gap-3 rounded-md border px-3"
              >
                <RadioGroupItem value={name} id={`choose-${name}`} />
                <Label htmlFor={`choose-${name}`} className="flex-1 py-2.5 text-base">
                  {name === "gmail" ? COPY.chooseGmail : COPY.chooseResend}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>

        <form
          action={dispatch}
          className="flex min-w-0 flex-col gap-4"
          aria-label={SERVICE_LABEL[selected]}
          onSubmit={() => setLastIntent(intentRef.current?.value ?? "test")}
        >
          <input type="hidden" name="intent" defaultValue="test" ref={intentRef} />
          <input type="hidden" name="service" value={selected} />
          <input type="hidden" name="version" value={row?.version ?? ""} />
          <input type="hidden" name="expectedActive" value={snapshot.active ?? ""} />
          <ServicePanel
            key={`${selected}-${row?.version ?? 0}`}
            service={selected}
            row={row}
            canWrite={snapshot.canWrite}
            state={state}
            pending={pending}
            onIntent={(intent) => {
              if (intentRef.current) intentRef.current.value = intent;
            }}
            active={snapshot.active}
            onActivate={() => fire("activate", selected)}
            onClear={() => fire("clear", selected)}
            onSwitchOff={() => fire("deactivate", selected)}
          />
        </form>
      </div>

      <ConflictNotice open={conflict} onClose={closeConflict} />
    </div>
  );
}
