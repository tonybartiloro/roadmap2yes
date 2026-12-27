"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { logCode } from "@/app/(app)/altro/foto-ospiti/log";
import { clientIp } from "@/features/auth/limiter-keys";
import { verifyCurrentCode } from "@/features/auth/login";
import { removeBatch } from "@/features/photos/removal";
// By the full path: a source test reads "./service-store" as the email one.
import { sealOauthCookie } from "@/features/photos/service-store";
import { newPhotoAddress } from "@/features/photos/tokens";
import { readSiteUrl } from "@/lib/app-config";
import { getNow } from "@/lib/clock";
import {
  authorizeUrl,
  connectR2,
  errorCode,
  newOauthState,
  revokeDrive,
  setUpB2,
} from "@/lib/storage";
import {
  checkAbandon,
  checkArrived,
  checkRead,
  checkRelay,
  checkStart,
  checkVerify,
  driveSecretInUse,
  saveCheckCode,
  savePending,
  type Actor,
  type Sending,
  type StartResult,
  type VerifyResult,
} from "./check";
import { CODE_SHAPE, type CheckKind } from "./codes";
import { OAUTH_COOKIE, RETURN_PATH } from "./paths";
import { getWriter, type Writer } from "./session";

/**
 * The writes of Opzioni > Foto degli ospiti. Who is acting comes from the session, never from the input; the
 * database checks the permission again. Keys typed in the forms live only inside the call and in the sealed box.
 */
export type Refused = {
  ok: false;
  reason: "forbidden" | "conflict" | "no_service" | "invalid" | "failed";
  message: string;
};
export type Done = { ok: true } | Refused;

const MESSAGES: Record<Refused["reason"], string> = {
  forbidden: "Non avete il permesso di cambiare queste impostazioni.",
  conflict: "Nel frattempo qualcosa è cambiato. Ecco le impostazioni di adesso.",
  no_service: "Prima collegate uno spazio dove mettere le foto.",
  invalid: "Controllate il valore scritto.",
  failed: "Non è andata. Riprovate tra poco.",
};
const refused = (reason: Refused["reason"], message = MESSAGES[reason]): Refused => ({
  ok: false,
  reason,
  message,
});

function fromRpc(error: { code?: string; message?: string }): Refused {
  if (error.code === "42501") return refused("forbidden");
  if (error.message === "changed_elsewhere") return refused("conflict");
  if (error.message === "no_service") return refused("no_service");
  if (error.message === "invalid_field") return refused("invalid");
  return refused("failed");
}

async function write(work: (writer: Writer) => Promise<Done>): Promise<Done> {
  try {
    const writer = await getWriter();
    if (!writer) return refused("forbidden");
    const result = await work(writer);
    revalidatePath("/altro/foto-ospiti");
    return result;
  } catch {
    return refused("failed");
  }
}

export type SettingsFields = {
  enabled?: boolean;
  stopped?: boolean;
  allow_videos?: boolean;
  max_photo_mb?: number;
  max_video_mb?: number;
  max_guest_mb?: number;
  max_total_mb?: number | null;
  gallery?: boolean;
  drive_videos?: boolean;
  review_first?: boolean;
  /** "YYYY-MM-DD", or null: as long as the uploads. */
  guests_until?: string | null;
};

async function setQr({ db }: Writer, oldId: string | null) {
  const address = newPhotoAddress("qr");
  return db.rpc("photo_qr_set", {
    p_old_id: oldId as string,
    p_id: address.id,
    p_hash: address.hash,
  });
}

/** Switching on for the first time also makes the QR (AC2: switched on, the couple has one). */
export async function saveSettings(version: number | null, fields: SettingsFields): Promise<Done> {
  return write(async (writer) => {
    const { error } = await writer.db.rpc("photo_settings_save", {
      p_version: version as number,
      p_fields: fields,
    });
    if (error) return fromRpc(error);
    if (fields.enabled) {
      const { data } = await writer.db.from("photo_settings").select("qr_id").maybeSingle();
      if (data && !data.qr_id) {
        const made = await setQr(writer, null);
        if (made.error) return fromRpc(made.error);
      }
    }
    return { ok: true };
  });
}

/** "Cambia il codice": the old address stops at once. */
export async function changeQr(oldId: string): Promise<Done> {
  return write(async (writer) => {
    const { error } = await setQr(writer, oldId);
    return error ? fromRpc(error) : { ok: true };
  });
}

export async function startTrial(): Promise<Done> {
  return write(async ({ db }) => {
    const address = newPhotoAddress("trial");
    const { error } = await db.rpc("photo_trial_set", { p_id: address.id, p_hash: address.hash });
    return error ? fromRpc(error) : { ok: true };
  });
}

export async function deleteFiles(trialOnly: boolean): Promise<Done> {
  return write(async ({ db }) => {
    const { error } = await db.rpc("photos_delete_all", { p_trial_only: trialOnly });
    return error ? fromRpc(error) : { ok: true };
  });
}

/** One batch off the services; the page repeats it while something is removed and something is left. */
export async function removeStep(): Promise<{ ok: true; removed: number; left: number } | Refused> {
  try {
    const writer = await getWriter();
    if (!writer) return refused("forbidden");
    const batch = await removeBatch({
      limit: 20,
      now: await getNow(),
      weddingId: writer.weddingId,
    });
    if (!batch) return refused("failed");
    if (batch.left === 0 || batch.removed === 0) revalidatePath("/altro/foto-ospiti");
    return { ok: true, removed: batch.removed, left: batch.left };
  } catch {
    return refused("failed");
  }
}

export async function pauseService(kind: CheckKind, version: number): Promise<Done> {
  return write(async ({ db }) => {
    const { error } = await db.rpc("photo_service_pause", { p_kind: kind, p_version: version });
    return error ? fromRpc(error) : { ok: true };
  });
}

/** null = the code is right. */
async function wrongCode(writer: Writer, code: string): Promise<string | null> {
  if (code === "") return "Scrivete il vostro codice di accesso.";
  const outcome = await verifyCurrentCode({
    email: writer.email,
    code,
    ip: clientIp(await headers()),
  });
  if (outcome.status === "ok") return null;
  if (outcome.status === "invalid") return "Il codice di accesso non è giusto.";
  if (outcome.status === "blocked") return "Troppi tentativi: aspettate qualche minuto.";
  return MESSAGES.failed;
}

/** "Scollega" asks for the access code, like connecting. */
export async function disconnectService(
  kind: CheckKind,
  version: number,
  accessCode: string,
): Promise<Done> {
  return write(async (writer) => {
    const wrong = await wrongCode(writer, accessCode);
    if (wrong) return refused("invalid", wrong);
    // Read before the database forgets it, revoked only once the space is really disconnected.
    const secret = kind === "drive" ? await driveSecretInUse(writer) : null;
    const { error } = await writer.db.rpc("photo_service_disconnect", {
      p_kind: kind,
      p_version: version,
    });
    if (error) return fromRpc(error);
    if (secret) await revokeDrive(secret);
    return { ok: true };
  });
}

// ------------------------------------------------------------------------------------- connecting

export type ConnectFailure = {
  ok: false;
  field?: "address" | "bucket" | "first" | "second" | "code";
  message?: string;
  /** One of our codes, shown with its explanation. */
  code?: string;
};

const fieldFailure = (field: ConnectFailure["field"], message: string): ConnectFailure => ({
  ok: false,
  field,
  message,
});

const actorOf = async (writer: Writer): Promise<Actor> => ({
  userId: writer.userId,
  weddingId: writer.weddingId,
  origin: new URL(readSiteUrl()).origin,
  now: await getNow(),
});

const BAD_SHAPE = /\s/;

/** Keeps the two codes of the Google project and returns where to go for the consent. */
export async function startDrive(input: {
  clientId: string;
  clientSecret: string;
  accessCode: string;
}): Promise<{ ok: true; url: string } | ConnectFailure> {
  try {
    const writer = await getWriter();
    if (!writer) return { ok: false, message: MESSAGES.forbidden };
    const clientId = String(input.clientId).trim();
    const clientSecret = String(input.clientSecret).trim();
    if (
      !clientId.endsWith(".apps.googleusercontent.com") ||
      BAD_SHAPE.test(clientId) ||
      clientId.length > 200
    ) {
      return fieldFailure(
        "first",
        "Il Client ID finisce con “.apps.googleusercontent.com”. Copiatelo di nuovo, intero.",
      );
    }
    if (clientSecret.length < 8 || clientSecret.length > 200 || BAD_SHAPE.test(clientSecret)) {
      return fieldFailure("second", "Incollate il Client secret, intero e senza spazi.");
    }
    const wrong = await wrongCode(writer, String(input.accessCode));
    if (wrong) return fieldFailure("code", wrong);

    const actor = await actorOf(writer);
    await savePending(actor, "drive", { clientId, clientSecret });
    const state = newOauthState();
    (await cookies()).set(OAUTH_COOKIE, sealOauthCookie(state, writer.weddingId, actor.now), {
      httpOnly: true,
      secure: actor.origin.startsWith("https:"),
      sameSite: "lax",
      path: RETURN_PATH,
      maxAge: 600,
    });
    return {
      ok: true,
      url: authorizeUrl({ ...state, clientId, redirectUri: `${actor.origin}${RETURN_PATH}` }),
    };
  } catch {
    return { ok: false, message: MESSAGES.failed };
  }
}

/** Uses the master key once (private bucket, a key for it alone) and keeps only that second key. */
export async function connectB2(input: {
  keyId: string;
  key: string;
  accessCode: string;
}): Promise<{ ok: true } | ConnectFailure> {
  try {
    const writer = await getWriter();
    if (!writer) return { ok: false, message: MESSAGES.forbidden };
    const keyId = String(input.keyId).trim();
    const key = String(input.key).trim();
    if (keyId.length < 8 || keyId.length > 100 || BAD_SHAPE.test(keyId)) {
      return fieldFailure("first", "Incollate il keyID, intero e senza spazi.");
    }
    if (key.length < 8 || key.length > 100 || BAD_SHAPE.test(key)) {
      return fieldFailure("second", "Incollate la applicationKey, intera e senza spazi.");
    }
    const wrong = await wrongCode(writer, String(input.accessCode));
    if (wrong) return fieldFailure("code", wrong);

    const actor = await actorOf(writer);
    let set: Awaited<ReturnType<typeof setUpB2>>;
    try {
      set = await setUpB2({ keyId, key }, actor.origin);
    } catch (error) {
      const code = errorCode("b2", 1, error);
      logCode(code);
      await keepCode(actor, "b2", code);
      return { ok: false, code };
    }
    await savePending(actor, "b2", { ...set.secret, config: set.config, account: set.account });
    return { ok: true };
  } catch {
    return { ok: false, message: MESSAGES.failed };
  }
}

/** Cloudflare: the bucket and its keys are the couple's; one listing proves them, then the check. */
export async function connectCloudflare(input: {
  address: string;
  bucket: string;
  keyId: string;
  key: string;
  accessCode: string;
}): Promise<{ ok: true } | ConnectFailure> {
  try {
    const writer = await getWriter();
    if (!writer) return { ok: false, message: MESSAGES.forbidden };
    const address = String(input.address).trim();
    const bucket = String(input.bucket).trim();
    const keyId = String(input.keyId).trim();
    const key = String(input.key).trim();
    if (address === "" || address.length > 300) {
      return fieldFailure("address", "Incollate l’indirizzo che vi dà Cloudflare.");
    }
    if (bucket.length > 63) return fieldFailure("bucket", "Il nome ha al massimo 63 caratteri.");
    if (keyId.length < 8 || keyId.length > 128 || BAD_SHAPE.test(keyId)) {
      return fieldFailure("first", "Incollate la Access Key ID, intera e senza spazi.");
    }
    if (key.length < 8 || key.length > 256 || BAD_SHAPE.test(key)) {
      return fieldFailure("second", "Incollate la Secret Access Key, intera e senza spazi.");
    }
    const wrong = await wrongCode(writer, String(input.accessCode));
    if (wrong) return fieldFailure("code", wrong);

    const actor = await actorOf(writer);
    let set: Awaited<ReturnType<typeof connectR2>>;
    try {
      set = await connectR2({ address, bucket, keyId, key });
    } catch (error) {
      const code = errorCode("r2", 1, error);
      logCode(code);
      await keepCode(actor, "r2", code);
      return { ok: false, code };
    }
    await savePending(actor, "r2", { ...set.secret, config: set.config, account: set.account });
    return { ok: true };
  } catch {
    return { ok: false, message: MESSAGES.failed };
  }
}

// ------------------------------------------------------------------------------------- the check

const asKind = (kind: CheckKind): CheckKind => (kind === "drive" || kind === "r2" ? kind : "b2");

async function checking<T>(
  kind: CheckKind,
  step: number,
  work: (actor: Actor) => Promise<T>,
): Promise<T | { ok: false; code: string }> {
  try {
    const writer = await getWriter();
    if (!writer) return { ok: false, code: errorCode(asKind(kind), step, null) };
    return await work(await actorOf(writer));
  } catch {
    return { ok: false, code: errorCode(asKind(kind), step, null) };
  }
}

/** The code of a failed step, saved: the settings page kept by the router would show the state of before. */
async function keepCode(...saved: Parameters<typeof saveCheckCode>): Promise<void> {
  await saveCheckCode(...saved);
  revalidatePath("/altro/foto-ospiti");
}

/** A failed step: in the log and in `check_code`, the same code as on the screen. */
async function noted<T extends { ok: boolean; code?: string }>(
  actor: Actor,
  kind: CheckKind,
  result: T,
): Promise<T> {
  if (!result.ok && result.code && CODE_SHAPE.test(result.code)) {
    logCode(result.code);
    await keepCode(actor, kind, result.code);
  }
  return result;
}

export async function startCheck(kind: CheckKind): Promise<StartResult> {
  return checking(kind, 1, async (actor) =>
    noted(actor, asKind(kind), await checkStart(actor, asKind(kind))),
  );
}

export async function arrivedCheck(kind: CheckKind, ticket: string) {
  return checking(kind, 5, async (actor) => checkArrived(actor, asKind(kind), String(ticket)));
}

export async function relayCheck(
  kind: CheckKind,
  ticket: string,
): Promise<Sending | { ok: false; code: string }> {
  return checking(kind, 5, async (actor) =>
    noted(actor, asKind(kind), await checkRelay(actor, asKind(kind), String(ticket))),
  );
}

/** Backblaze and Cloudflare: where the browser reads the test file back, before the server's own reading. */
export async function openCheckRead(kind: CheckKind, ticket: string) {
  return checking(kind, 6, async (actor) =>
    noted(actor, asKind(kind), await checkRead(actor, asKind(kind), String(ticket))),
  );
}

export async function verifyCheck(
  kind: CheckKind,
  ticket: string,
  hash: string,
): Promise<VerifyResult> {
  return checking(kind, 6, async (actor) => {
    const result = await noted(
      actor,
      asKind(kind),
      await checkVerify(actor, asKind(kind), String(ticket), String(hash).slice(0, 64)),
    );
    if (result.ok) revalidatePath("/altro/foto-ospiti");
    return result;
  });
}

/** What only the browser saw (step 5). `code` is one of ours, or it is ignored. */
export async function failCheck(
  kind: CheckKind,
  ticket: string | null,
  code: string,
): Promise<void> {
  await checking(kind, 5, async (actor) => {
    await checkAbandon(actor, asKind(kind), ticket === null ? null : String(ticket));
    await noted(actor, asKind(kind), { ok: false, code: String(code) });
  });
}
