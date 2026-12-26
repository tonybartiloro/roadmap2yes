import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { StorageError, type StorageWord } from "./errors";
import { json, send, string } from "./http";
import type { DriveSecret, StorageDeps } from "./types";

const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const REVOKE = "https://oauth2.googleapis.com/revoke";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export type OauthState = { state: string; verifier: string };

/** New `state` and PKCE verifier: the caller keeps them in its sealed cookie and compares `state` on return. */
export function newOauthState(): OauthState {
  return {
    state: randomBytes(24).toString("base64url"),
    verifier: randomBytes(48).toString("base64url"),
  };
}

export function authorizeUrl(
  input: OauthState & { clientId: string; redirectUri: string },
): string {
  const url = new URL(AUTHORIZE);
  url.search = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: DRIVE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state: input.state,
    code_challenge: createHash("sha256").update(input.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

const WORDS: Record<string, StorageWord> = {
  invalid_grant: "RICOLLEGA",
  invalid_client: "CHIAVE",
  unauthorized_client: "CHIAVE",
  access_denied: "NEGATO",
};

async function tokenCall(params: Record<string, string>, deps: StorageDeps, step?: number) {
  const response = await send("drive", deps, TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  const body = await json("drive", response);
  if (!response.ok) {
    const code = string(body.error);
    throw new StorageError(
      "drive",
      Object.hasOwn(WORDS, code) ? WORDS[code] : undefined,
      response.status,
      step,
    );
  }
  return body;
}

export async function exchangeCode(
  input: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    code: string;
    verifier: string;
  },
  deps: StorageDeps = {},
): Promise<DriveSecret> {
  const body = await tokenCall(
    {
      grant_type: "authorization_code",
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      code: input.code,
      code_verifier: input.verifier,
    },
    deps,
    1,
  );
  if (!string(body.scope).split(" ").includes(DRIVE_SCOPE)) {
    throw new StorageError("drive", "NEGATO", undefined, 1);
  }
  const refreshToken = string(body.refresh_token);
  if (!refreshToken) throw new StorageError("drive", "RISPOSTA", undefined, 1);
  return { clientId: input.clientId, clientSecret: input.clientSecret, refreshToken };
}

// Access tokens live only here, in memory: asked again only when about to expire or refused.
const tokens = new Map<string, { value: string; until: number }>();
const cacheKey = (s: DriveSecret) =>
  createHash("sha256")
    .update(`${s.clientId}\0${s.clientSecret}\0${s.refreshToken}`)
    .digest("base64");

/** "Scollega": Google forgets the permission it gave us. Best effort, never throws: our copy is deleted anyway. */
export async function revokeDrive(secret: DriveSecret, deps: StorageDeps = {}): Promise<void> {
  forgetToken(secret);
  try {
    await send("drive", deps, REVOKE, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: secret.refreshToken }).toString(),
    });
  } catch {
    // The couple can also remove the access from their Google account.
  }
}

export function forgetToken(secret: DriveSecret): void {
  tokens.delete(cacheKey(secret));
}

export async function accessToken(secret: DriveSecret, deps: StorageDeps = {}): Promise<string> {
  const now = (deps.now?.() ?? new Date()).getTime();
  const key = cacheKey(secret);
  const cached = tokens.get(key);
  if (cached && now < cached.until) return cached.value;
  const body = await tokenCall(
    {
      grant_type: "refresh_token",
      client_id: secret.clientId,
      client_secret: secret.clientSecret,
      refresh_token: secret.refreshToken,
    },
    deps,
  );
  const value = string(body.access_token);
  if (!value) throw new StorageError("drive", "RISPOSTA");
  tokens.set(key, { value, until: now + (Number(body.expires_in ?? 3600) - 60) * 1000 });
  return value;
}
