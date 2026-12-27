import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SendOutcome } from "@/lib/push/send";

/**
 * The tenth scope of the secret key (ADR-0022): ONLY the `push_*` functions meant for the server, because a
 * guest's answer has no session. Every call is bounded and answers `null` on any failure, a database without the
 * migration included; only a fixed code is logged.
 */
const TIMEOUT_MS = 5000;

export interface Target {
  readonly id: string;
  readonly claim: string;
  readonly weddingId: string;
  readonly endpoint: string;
  readonly p256dh: Buffer;
  readonly auth: Buffer;
  readonly publicKey: Buffer;
  readonly secretBox: Buffer;
}

export interface Pending extends Target {
  readonly invites: number;
  readonly yes: number;
  readonly no: number;
  readonly who: string | null;
}

export interface StoredKeys {
  readonly publicKey: Buffer;
  readonly secretBox: Buffer;
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === "object" && value !== null;
const hex = (value: unknown) => Buffer.from(String(value), "hex");
const bytea = (value: Buffer) => `\\x${value.toString("hex")}`;

async function call(
  name: string,
  args: Record<string, unknown>,
): Promise<{ data: unknown } | null> {
  try {
    const { data, error } = await createAdminClient()
      .rpc(name as "push_take", args)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (!error) return { data };
  } catch {
    // same as an error answer
  }
  console.error(`[push] ${name}:failed`);
  return null;
}

/** `undefined` = not read; `null` = this wedding has no keys yet. With `save`, the pair kept is returned. */
export async function storedKeys(
  weddingId: string,
  save?: { publicKey: Buffer; secretBox: Buffer; replaces?: Buffer },
): Promise<StoredKeys | null | undefined> {
  const answer = await call("push_key_save", {
    p_wedding: weddingId,
    ...(save
      ? {
          p_public: bytea(save.publicKey),
          p_box: bytea(save.secretBox),
          ...(save.replaces ? { p_replaces: bytea(save.replaces) } : {}),
        }
      : {}),
  });
  if (!answer) return undefined;
  if (!isRow(answer.data)) return null;
  return { publicKey: hex(answer.data["public_key"]), secretBox: hex(answer.data["secret_box"]) };
}

/** The wedding that has something to say after the answer of this link, or `null`. */
export async function noteAnswer(tokenHash: string, now: Date): Promise<string | null> {
  const answer = await call("push_note", { p_token_hash: tokenHash, p_now: now.toISOString() });
  const data = answer?.data;
  return isRow(data) && data["waiting"] === true && typeof data["wedding"] === "string"
    ? data["wedding"]
    : null;
}

function target(row: Row): Target {
  return {
    id: String(row["id"]),
    claim: String(row["claim"]),
    weddingId: String(row["wedding_id"]),
    endpoint: String(row["endpoint"]),
    p256dh: hex(row["p256dh"]),
    auth: hex(row["auth"]),
    publicKey: hex(row["public_key"]),
    secretBox: hex(row["secret_box"]),
  };
}

/** `null` = every wedding (the morning job). */
export async function takePending(weddingId: string | null, now: Date): Promise<Pending[]> {
  const answer = await call("push_take", {
    ...(weddingId ? { p_wedding: weddingId } : {}),
    p_now: now.toISOString(),
  });
  if (!Array.isArray(answer?.data)) return [];
  return answer.data.filter(isRow).map((row) => ({
    ...target(row),
    invites: Number(row["invites"]),
    yes: Number(row["yes"]),
    no: Number(row["no"]),
    who: typeof row["who"] === "string" ? row["who"] : null,
  }));
}

export async function takeTest(
  deviceId: string,
  userId: string,
  now: Date,
): Promise<Target | "gone" | "limit" | null> {
  const answer = await call("push_test_take", {
    p_device: deviceId,
    p_user: userId,
    p_now: now.toISOString(),
  });
  const data = answer?.data;
  if (!isRow(data)) return null;
  if (data["ok"] === true) return target(data);
  return data["reason"] === "limit" ? "limit" : "gone";
}

export async function settle(target: Target, outcome: SendOutcome): Promise<void> {
  await call("push_done", { p_device: target.id, p_claim: target.claim, p_outcome: outcome });
}
