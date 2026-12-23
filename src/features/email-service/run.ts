import "server-only";
import { z } from "zod";
import { createGmailSender } from "@/lib/email/gmail";
import { escapeHtml } from "@/lib/email/escape";
import { parseGuestCap } from "@/lib/email/guest-cap";
import { ResendSender } from "@/lib/email/resend";
import { MAX_SECRET_CHARS, SecretBoxError, openSecret, sealSecret } from "@/lib/email/secret-box";
import { formatFrom } from "@/lib/email/service";
import {
  ServiceStoreError,
  readStoredService,
  saveStoredService,
  takeTestSlot,
  type StoredEmailService,
} from "@/lib/email/service-store";
import type { EmailSender } from "@/lib/email/types";
import { verifyCurrentCode } from "@/features/auth/login";
import { COPY, SERVICE_LABEL, runningFrom, testedTo } from "./copy";
import type { Db } from "./data";
import type { ServiceActionState, ServiceName } from "./types";

/**
 * The work of every action of "Servizio email". The password or key comes in with the form, is used and sealed
 * here and goes nowhere else: it is never in the returned state, an error, a log or the URL. Messages are
 * fixed texts chosen by code (never the provider's own words, which can quote the account).
 * Order of every action: permission first, then the rules of the fields, then the access code (for a new
 * password or key, or a changed address), then the test send, and only then the save.
 */
const ADDRESS = /^[^@\s<>",;:()[\]\\]+@[^@\s<>",;:()[\]\\]+\.[^@\s<>",;:()[\]\\]+$/;
const GMAIL_ADDRESS = /@gmail\.com$/i;
const APP_PASSWORD = /^[a-z]{16}$/i;
const CONTROL =
  /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;
const service = z.enum(["gmail", "resend"]);
const text = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.trim());
const optionalVersion = z
  .string()
  .transform((value) => (value === "" ? null : Number(value)))
  .pipe(z.number().int().min(1).nullable());
const optionalService = z
  .string()
  .transform((value) => (value === "" ? null : value))
  .pipe(service.nullable());

const formSchema = z.object({
  intent: z.enum(["test", "save", "activate", "deactivate", "clear"]),
  service,
  version: optionalVersion,
  expectedActive: optionalService,
  address: text(254),
  senderName: text(80),
  replyTo: text(254),
  /** Absent (a page opened before release 4) = keep the saved limit; empty = the usual one. */
  guestCap: text(20).optional(),
  secret: z
    .string()
    .max(MAX_SECRET_CHARS + 200)
    .transform((value) => value.trim()),
  currentCode: z.string().max(256),
});
export type ServiceInput = z.infer<typeof formSchema>;

export function parseServiceForm(form: FormData): ServiceInput | null {
  const raw: Record<string, string> = {};
  for (const key of Object.keys(formSchema.shape)) {
    const value = form.get(key);
    if (key === "guestCap" && value === null) continue;
    raw[key] = typeof value === "string" ? value : "";
  }
  const parsed = formSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** What a successful action changed, for the notice to both partners. */
export type Change = "credentials" | "on" | "off" | "cleared";

export type RunDeps = {
  db: Db;
  /** From `auth.getUser()`, never from the form. */
  userId: string;
  userEmail: string;
  ip: string | null;
  readStored: typeof readStoredService;
  save: typeof saveStoredService;
  takeSlot: typeof takeTestSlot;
  verifyCode: typeof verifyCurrentCode;
  makeSender: (name: ServiceName, config: SenderConfig) => EmailSender;
  seal: typeof sealSecret;
  open: typeof openSecret;
  changed: (what: Change, name: ServiceName) => void;
};

export type SenderConfig = {
  address: string;
  secret: string;
  from: string;
  replyTo: string | null;
};

export function defaultSender(name: ServiceName, config: SenderConfig): EmailSender {
  const replyTo = config.replyTo ?? undefined;
  return name === "gmail"
    ? createGmailSender({
        user: config.address,
        appPassword: config.secret.replace(/\s+/g, ""),
        from: config.from,
        replyTo,
      })
    : new ResendSender(config.secret, config.from, undefined, replyTo);
}

type ErrorState = Extract<ServiceActionState, { status: "error" }>;
const fail = (message: string, extra: Partial<ErrorState> = {}): ServiceActionState => ({
  status: "error",
  kind: "other",
  message,
  ...extra,
});
const failField = (name: NonNullable<ErrorState["field"]>["name"], message: string) =>
  fail(message, { field: { name, message } });
const testFailed = (message: string): ServiceActionState => ({
  status: "error",
  kind: "test_failed",
  message,
});

/** A provider's error code, as a sentence of what to do. */
export function providerMessage(
  name: ServiceName,
  result: { error: string; retryable: boolean; uncertain?: true },
): string {
  if (result.uncertain) return COPY.errors.uncertain;
  if (name === "gmail" && result.error === "gmail_auth_failed") return COPY.errors.gmailAuth;
  if (name === "resend" && result.error === "resend_http_401") return COPY.errors.resendAuth;
  if (name === "resend" && result.error === "resend_http_403") return COPY.errors.resendDomain;
  return COPY.errors.network;
}

/** The code the database raised (`changed_elsewhere`...), or the field it refused (`address:invalid_email`). */
function fromCode(code: string, details?: string | null): ServiceActionState {
  if (code === "insufficient_privilege") return fail(COPY.errors.forbidden);
  if (code === "changed_elsewhere") {
    return { status: "error", kind: "conflict", message: COPY.conflict.body };
  }
  if (code === "test_needed") return fail(COPY.errors.testNeeded);
  if (code === "not_configured") return fail(COPY.errors.notConfigured);
  if (code === "invalid_field") {
    const [field, reason] = (details ?? "").split(":");
    if (field === "address") return failField("address", COPY.errors.invalidAddress);
    if (field === "reply_to") {
      return failField(
        "replyTo",
        reason === "required" ? COPY.errors.replyNeeded : COPY.errors.invalidAddress,
      );
    }
    if (field === "sender_name") return failField("senderName", COPY.errors.invalidName);
    if (field === "secret") return failField("secret", COPY.errors.secretNeeded);
  }
  return fail(COPY.errors.generic);
}

type RpcError = { code?: string; message?: string; details?: string | null };
const fromRpc = (error: RpcError): ServiceActionState =>
  error.code === "42501"
    ? fail(COPY.errors.forbidden)
    : fromCode(error.message ?? "", error.details);
const fromStore = (error: unknown): ServiceActionState =>
  error instanceof ServiceStoreError ? fromCode(error.code) : fail(COPY.errors.generic);

/** The app password Google shows has spaces between groups of four; they are not part of it. */
const appPassword = (value: string) => value.replace(/\s+/g, "");

/** Checks the plain fields; a wrong one is named next to its field. */
function checkFields(input: ServiceInput, withAddress = true): ServiceActionState | null {
  if (withAddress && (!ADDRESS.test(input.address) || CONTROL.test(input.address))) {
    return failField("address", COPY.errors.invalidAddress);
  }
  if (withAddress && input.service === "gmail" && !GMAIL_ADDRESS.test(input.address)) {
    return failField("address", COPY.errors.gmailAddress);
  }
  if (input.service === "resend" && input.replyTo === "") {
    return failField("replyTo", COPY.errors.replyNeeded);
  }
  if (input.replyTo !== "" && (!ADDRESS.test(input.replyTo) || CONTROL.test(input.replyTo))) {
    return failField("replyTo", COPY.errors.invalidAddress);
  }
  if (CONTROL.test(input.senderName)) return failField("senderName", COPY.errors.invalidName);
  if (input.guestCap !== undefined && parseGuestCap(input.service, input.guestCap) === undefined) {
    return failField("guestCap", COPY.errors.guestCap[input.service]);
  }
  if (
    input.service === "gmail" &&
    input.secret !== "" &&
    !APP_PASSWORD.test(appPassword(input.secret))
  ) {
    return failField("secret", COPY.errors.gmailPassword);
  }
  return null;
}

/** Call it after `checkFields`. A key that is not here keeps the saved value. */
function fieldsOf(input: ServiceInput): Record<string, string | number | null> {
  const cap =
    input.guestCap === undefined ? undefined : parseGuestCap(input.service, input.guestCap);
  return {
    sender_name: input.senderName === "" ? null : input.senderName,
    reply_to: input.replyTo === "" ? null : input.replyTo,
    ...(cap === undefined ? {} : { guest_daily_cap: cap }),
  };
}

async function weddingId(db: Db): Promise<string | null> {
  const { data } = await db.from("weddings").select("id").limit(1).maybeSingle();
  return data?.id ?? null;
}

async function mayWrite(db: Db, id: string): Promise<boolean> {
  const { data, error } = await db.rpc("has_permission", {
    p_wedding_id: id,
    p_area: "email_service",
    p_action: "write",
  });
  return !error && data === true;
}

/** The access code, checked under the login limiter. `null` = fine; otherwise the state to show. */
async function checkCode(deps: RunDeps, input: ServiceInput): Promise<ServiceActionState | null> {
  if (input.currentCode === "") return failField("code", COPY.errors.codeNeeded);
  const outcome = await deps.verifyCode({
    email: deps.userEmail,
    code: input.currentCode,
    ip: deps.ip,
  });
  if (outcome.status === "ok") return null;
  if (outcome.status === "invalid") return failField("code", COPY.errors.wrongCode);
  if (outcome.status === "blocked") return fail(COPY.errors.tooMany);
  return fail(COPY.errors.generic);
}

function testMessage(to: string) {
  const line = "Questa è una prova: le email dell'app partono da qui.";
  return {
    to,
    subject: "Prova delle email di roadmap2yes",
    text: `${line}\n\nSe la leggi, puoi tornare nell'app e accendere le email.`,
    html: `<p>${escapeHtml(line)}</p><p>Se la leggi, puoi tornare nell'app e accendere le email.</p>`,
  };
}

async function sendTest(
  deps: RunDeps,
  input: ServiceInput,
  wedding: string,
): Promise<ServiceActionState> {
  const checked = checkFields(input);
  if (checked) return checked;
  if (input.secret === "" && input.version === null)
    return failField("secret", COPY.errors.secretNeeded);

  let stored: StoredEmailService | null = null;
  try {
    stored = await deps.readStored({
      weddingId: wedding,
      service: input.service,
      withSecret: input.secret === "",
    });
  } catch {
    return fail(COPY.errors.generic);
  }
  if (input.version !== null && !stored) return fail(COPY.errors.notConfigured);

  const addressesChanged =
    !stored || stored.address !== input.address || (stored.reply_to ?? "") !== input.replyTo;
  if (input.secret !== "" || addressesChanged) {
    const refused = await checkCode(deps, input);
    if (refused) return refused;
  }

  let secret = input.service === "gmail" ? appPassword(input.secret) : input.secret;
  if (input.secret === "") {
    if (!stored?.secret_box) return fail(COPY.errors.notConfigured);
    try {
      secret = deps.open(Buffer.from(stored.secret_box, "base64"), {
        weddingId: stored.wedding_id,
        service: input.service,
      });
    } catch (error) {
      if (error instanceof SecretBoxError) {
        return fail(input.service === "gmail" ? COPY.unreadable : COPY.unreadableKey);
      }
      return fail(COPY.errors.generic);
    }
  }

  if (!(await deps.takeSlot(deps.userId))) return testFailed(COPY.errors.tooMany);
  const sender = deps.makeSender(input.service, {
    address: input.address,
    secret,
    from: formatFrom(input.senderName || null, input.address),
    replyTo: input.replyTo || null,
  });
  const sent = await sender.send(testMessage(deps.userEmail));
  if (!sent.ok) return testFailed(providerMessage(input.service, sent));

  let box: Uint8Array | null = null;
  if (input.secret !== "") {
    try {
      box = deps.seal(secret, { weddingId: wedding, service: input.service });
    } catch {
      return fail(COPY.errors.generic);
    }
  }
  try {
    await deps.save(deps.userId, {
      service: input.service,
      expectedVersion: input.version,
      fields: { address: input.address, ...fieldsOf(input) },
      secretBox: box,
      tested: true,
    });
  } catch (error) {
    return fromStore(error);
  }
  if (box || addressesChanged) deps.changed("credentials", input.service);
  return { status: "ok", kind: "tested", message: testedTo(deps.userEmail) };
}

async function saveFields(deps: RunDeps, input: ServiceInput): Promise<ServiceActionState> {
  const checked = checkFields({ ...input, secret: "" }, false);
  if (checked) return checked;
  try {
    await deps.save(deps.userId, {
      service: input.service,
      expectedVersion: input.version,
      fields: fieldsOf(input),
      secretBox: null,
      tested: false,
    });
  } catch (error) {
    return fromStore(error);
  }
  return { status: "ok", kind: "saved", message: COPY.saved };
}

/** Runs one action of the page. Never throws; the state it returns holds only fixed texts and the partner's email. */
export async function runServiceAction(
  deps: RunDeps,
  input: ServiceInput,
): Promise<ServiceActionState> {
  try {
    const wedding = await weddingId(deps.db);
    if (!wedding || !(await mayWrite(deps.db, wedding))) return fail(COPY.errors.forbidden);
    switch (input.intent) {
      case "test":
        return await sendTest(deps, input, wedding);
      case "save":
        if (input.version === null) return fail(COPY.errors.notConfigured);
        return await saveFields(deps, input);
      case "activate": {
        const done = await deps.db.rpc("email_service_activate", {
          p_service: input.service,
          p_expected_active: input.expectedActive as string,
        });
        if (done.error) {
          const state = fromRpc(done.error);
          return state.status === "error" && state.message === COPY.errors.testNeeded
            ? fail(COPY.errors.switchTestNeeded)
            : state;
        }
        deps.changed("on", input.service);
        return {
          status: "ok",
          kind: "on",
          message: runningFrom(input.service, input.address || null),
        };
      }
      case "deactivate": {
        const done = await deps.db.rpc("email_service_activate", {
          p_service: null as unknown as string,
          p_expected_active: input.expectedActive as string,
        });
        if (done.error) return fromRpc(done.error);
        deps.changed("off", input.expectedActive ?? input.service);
        return { status: "ok", kind: "off", message: COPY.off };
      }
      case "clear": {
        if (input.version === null) return fail(COPY.errors.notConfigured);
        const done = await deps.db.rpc("email_service_clear", {
          p_service: input.service,
          p_expected_version: input.version,
        });
        if (done.error) return fromRpc(done.error);
        deps.changed("cleared", input.service);
        return {
          status: "ok",
          kind: "cleared",
          message: `${SERVICE_LABEL[input.service]}: dati tolti.`,
        };
      }
    }
  } catch {
    return fail(COPY.errors.generic);
  }
}
