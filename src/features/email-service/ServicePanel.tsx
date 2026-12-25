"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GUEST_CAPS } from "@/lib/email/guest-cap";
import { COPY, SERVICE_LABEL, savedOn } from "./copy";
import { ConfirmButton } from "./ServiceDialogs";
import { type ServiceActionState, type ServiceName, type ServiceRow } from "./types";

type FieldName = "address" | "secret" | "replyTo" | "senderName" | "guestCap" | "code";
export const WRAP = "h-auto min-h-11 py-2 whitespace-normal text-center";

function Field({
  service,
  name,
  label,
  help,
  error,
  children,
}: {
  service: ServiceName;
  name: FieldName;
  label: string;
  help?: string;
  error?: string;
  children: (props: {
    id: string;
    "aria-describedby": string | undefined;
    "aria-invalid": true | undefined;
  }) => ReactNode;
}) {
  const id = `${service}-${name}`;
  const describedBy =
    [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {help ? (
        <p id={`${id}-help`} className="text-muted-foreground text-sm">
          {help}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The fields of one service. The password or key is typed here and sent with the form: it is not kept after a
 * submit (cleared whatever the answer), never drawn back from the server, and the field is a masked TEXT box with
 * `autocomplete="off"` so the browser does not offer to save it as the login.
 */
export function ServicePanel({
  service,
  row,
  canWrite,
  state,
  pending,
  onIntent,
  onActivate,
  active,
  onClear,
  onSwitchOff,
}: {
  service: ServiceName;
  row: ServiceRow | null;
  canWrite: boolean;
  state: ServiceActionState;
  pending: boolean;
  /** Which button of the form is about to submit it. */
  onIntent: (intent: "test" | "save") => void;
  active: ServiceName | null;
  onActivate: () => void;
  onClear: () => void;
  onSwitchOff: () => void;
}) {
  const label = SERVICE_LABEL[service];
  const hasSecret = Boolean(row?.secretSavedAt);
  const [writingNew, setWritingNew] = useState(!hasSecret);
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState(row?.address ?? "");
  const [replyTo, setReplyTo] = useState(row?.replyTo ?? "");
  const [senderName, setSenderName] = useState(row?.senderName ?? "");
  const [guestCap, setGuestCap] = useState(
    String(row?.guestDailyCap ?? GUEST_CAPS[service].default),
  );

  // After every answer the password and the code are gone from the screen (state adjusted while rendering).
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    setSecret("");
    setCode("");
  }

  const fieldError = (name: FieldName) =>
    state.status === "error" && state.field?.name === name ? state.field.message : undefined;
  useEffect(() => {
    if (state.status === "error" && state.field) {
      document.getElementById(`${service}-${state.field.name}`)?.focus();
    }
  }, [state, service]);

  const readOnly = !canWrite;
  const busy = pending;
  // The access code is asked for what could send the app's mail somewhere else: a new password or key, or other
  // addresses than the saved ones (SEC-4). The server checks it again.
  const secretShown = !hasSecret || writingNew;
  const codeNeeded =
    secretShown || address !== (row?.address ?? "") || replyTo !== (row?.replyTo ?? "");
  // One primary button at a time: after a good test it is "accendi".
  const canSwitchOn = Boolean(row?.readyToSwitchOn && !row.isActive);
  const submit = (intent: "test" | "save") => () => onIntent(intent);

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid={`panel-${service}`}>
      <Field
        service={service}
        name="address"
        label={COPY.fields[service].address}
        error={fieldError("address")}
      >
        {(props) => (
          <Input
            {...props}
            name="address"
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={address}
            disabled={readOnly}
            onChange={(event) => setAddress(event.target.value)}
          />
        )}
      </Field>

      {hasSecret && !writingNew ? (
        <div className="flex flex-col gap-2 sm:items-start" data-testid={`secret-saved-${service}`}>
          <p className="font-semibold">{COPY.fields[service].secret}</p>
          <p>{savedOn(row?.secretSavedAt ?? "")}</p>
          {!readOnly ? (
            <Button
              type="button"
              variant="outline"
              className={WRAP}
              disabled={busy}
              onClick={() => setWritingNew(true)}
            >
              {COPY.newSecret}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <Field
            service={service}
            name="secret"
            label={COPY.fields[service].secret}
            help={COPY.secretHelp[service]}
            error={fieldError("secret")}
          >
            {(props) => (
              <Input
                {...props}
                name="secret"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-1p-ignore
                data-lpignore="true"
                data-form-type="other"
                className="[-webkit-text-security:disc]"
                value={secret}
                disabled={readOnly}
                onChange={(event) => setSecret(event.target.value)}
              />
            )}
          </Field>
          {hasSecret && !readOnly ? (
            <Button
              type="button"
              variant="outline"
              className={`${WRAP} sm:self-start`}
              disabled={busy}
              onClick={() => setWritingNew(false)}
            >
              {COPY.keepSecret}
            </Button>
          ) : null}
        </>
      )}

      {codeNeeded ? (
        <Field
          service={service}
          name="code"
          label={COPY.fields.code}
          help={COPY.codeHelp}
          error={fieldError("code")}
        >
          {(props) => (
            <Input
              {...props}
              name="currentCode"
              type="password"
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={code}
              disabled={readOnly}
              onChange={(event) => setCode(event.target.value)}
            />
          )}
        </Field>
      ) : null}
      {service === "resend" ? (
        <Field
          service={service}
          name="replyTo"
          label={COPY.fields.replyTo}
          error={fieldError("replyTo")}
        >
          {(props) => (
            <Input
              {...props}
              name="replyTo"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={replyTo}
              disabled={readOnly}
              onChange={(event) => setReplyTo(event.target.value)}
            />
          )}
        </Field>
      ) : null}
      <Field
        service={service}
        name="senderName"
        label={COPY.fields.senderName}
        error={fieldError("senderName")}
      >
        {(props) => (
          <Input
            {...props}
            name="senderName"
            type="text"
            autoComplete="off"
            maxLength={80}
            value={senderName}
            disabled={readOnly}
            onChange={(event) => setSenderName(event.target.value)}
          />
        )}
      </Field>
      <Field
        service={service}
        name="guestCap"
        label={COPY.fields.guestCap}
        help={COPY.guestCapHelp[service]}
        error={fieldError("guestCap")}
      >
        {(props) => (
          <Input
            {...props}
            name="guestCap"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={guestCap}
            disabled={readOnly}
            onChange={(event) => setGuestCap(event.target.value)}
          />
        )}
      </Field>

      {!readOnly ? (
        <div className="flex flex-col gap-2 sm:items-start">
          <Button
            type="submit"
            size="lg"
            variant={canSwitchOn ? "outline" : "default"}
            className={WRAP}
            disabled={busy}
            aria-busy={busy}
            onClick={submit("test")}
          >
            {busy ? <Loader2 aria-hidden className="size-5 animate-spin" /> : null}
            {COPY.test}
          </Button>
          {row ? (
            <Button
              type="submit"
              variant="outline"
              className={WRAP}
              disabled={busy}
              onClick={submit("save")}
            >
              {COPY.save}
            </Button>
          ) : null}
          {canSwitchOn ? (
            active && active !== service ? (
              <ConfirmButton
                variant="default"
                label={`È arrivata, accendi ${label}`}
                title={COPY.confirm.switchTitle}
                body={COPY.confirm.switchBody(label, SERVICE_LABEL[active])}
                confirmLabel={COPY.confirm.switchOk(label)}
                onConfirm={onActivate}
                disabled={busy}
              />
            ) : (
              <Button type="button" className={WRAP} disabled={busy} onClick={onActivate}>
                È arrivata, accendi {label}
              </Button>
            )
          ) : null}
          {row?.isActive ? (
            <ConfirmButton
              label={COPY.turnOff}
              title={COPY.confirm.offTitle}
              body={COPY.confirm.offBody}
              confirmLabel={COPY.turnOff}
              onConfirm={onSwitchOff}
              disabled={busy}
            />
          ) : null}
          {hasSecret ? (
            <ConfirmButton
              variant="ghost"
              label={COPY.clearSecret[service]}
              title={service === "gmail" ? COPY.confirm.clearTitle : COPY.confirm.clearTitleKey}
              body={COPY.confirm.clearBody}
              confirmLabel={COPY.confirm.clearOk}
              onConfirm={onClear}
              disabled={busy}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
