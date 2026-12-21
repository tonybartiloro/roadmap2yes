import { execFileSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import {
  anonClient,
  createUser,
  serviceClient,
  uniqueEmail,
  type TestUser,
} from "../support/supabase";

/**
 * FEAT-2026-020, T1 / ADR-0009: the hypotheses H1-H6 about `auth.admin.generateLink({ type:
 * 'recovery' })` against the LOCAL GoTrue (version printed by `auth version` in the container).
 * The app will send the recovery email itself with the `hashed_token`, so everything rests on this.
 * What the local stack can NOT prove: the hosted Auth version and its `max_frequency` (runbook).
 *
 * Each negative check sits next to a positive control that uses the same helper:
 *   - H1 "no email": a control mail is really captured by the same query on both catchers;
 *   - H3/H4: the control is the token that is accepted (H3 first call, H4 the newest link);
 *   - H5: a link left untouched is accepted, the one aged by 61 minutes is refused.
 */

const DB_CONTAINER = "supabase_db_roadmap2yes";
const AUTH_CATCHER = process.env["CLI_MAILPIT_API_URL"] ?? "http://127.0.0.1:54424";
const APP_CATCHER = process.env["MAILPIT_API_URL"] ?? "http://127.0.0.1:54426";

/** One psql call, several statements (cleanups and clock shifts are grouped in a single call). */
function sql(statement: string): void {
  execFileSync(
    "docker",
    [
      "exec",
      DB_CONTAINER,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      statement,
    ],
    { stdio: "pipe" },
  );
}

const created: string[] = [];

async function newUser(): Promise<TestUser> {
  const user = await createUser();
  created.push(user.id);
  return user;
}

async function generate(email: string) {
  const { data, error } = await serviceClient().auth.admin.generateLink({
    type: "recovery",
    email,
  });
  return { data, error };
}

async function hashedToken(email: string): Promise<string> {
  const { data, error } = await generate(email);
  if (error || !data.properties?.hashed_token)
    throw new Error(`generateLink failed: ${error?.message}`);
  return data.properties.hashed_token;
}

/** True when the token is accepted. A fresh anonymous client per call: no shared session. */
async function verifies(tokenHash: string) {
  const { data, error } = await anonClient().auth.verifyOtp({
    token_hash: tokenHash,
    type: "recovery",
  });
  return { ok: error === null && Boolean(data.session), error };
}

/** Messages in a Mailpit whose recipient is `email` (same query for control and negative checks). */
async function messagesTo(catcher: string, email: string): Promise<number> {
  const response = await fetch(
    `${catcher}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
  );
  if (!response.ok) throw new Error(`Mailpit search ${catcher} -> ${response.status}`);
  const json = (await response.json()) as { messages_count: number };
  return json.messages_count;
}

/** Positive control for a catcher: a real message goes in and the same query finds it. */
async function sendControl(catcher: string, to: string): Promise<void> {
  const response = await fetch(`${catcher}/api/v1/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      From: { Email: "control@example.test" },
      To: [{ Email: to }],
      Subject: "catcher control",
      Text: "control",
    }),
  });
  if (!response.ok) throw new Error(`Mailpit send ${catcher} -> ${response.status}`);
}

async function userCount(email: string): Promise<number> {
  const { data, error } = await serviceClient().auth.admin.listUsers({ perPage: 1000 });
  if (error) throw new Error(error.message);
  return data.users.filter((u) => u.email === email).length;
}

afterAll(() => {
  if (created.length === 0) return;
  const ids = created.map((id) => `'${id}'`).join(",");
  sql(
    `delete from auth.one_time_tokens where user_id in (${ids}); delete from auth.users where id in (${ids})`,
  );
});

describe("H1: generateLink recovery returns the hashed token and the user, and sends nothing", () => {
  it("returns hashed_token + user, and no mail reaches either catcher (controls prove the query)", async () => {
    const user = await newUser();

    const { data, error } = await generate(user.email);

    expect(error).toBeNull();
    expect(data.properties?.hashed_token).toMatch(/\S{10,}/);
    expect(data.properties?.action_link).toBeTruthy(); // never to be logged (ADR-0009 §5)
    expect(data.user?.id).toBe(user.id);
    expect(data.user?.email).toBe(user.email);

    // Controls: the same query finds a message that really arrives, on both catchers.
    await sendControl(AUTH_CATCHER, user.email);
    await sendControl(APP_CATCHER, user.email);
    // A late mail must not slip past the count: wait until the controls are visible on both catchers,
    // then a further 2 s (Auth hands mail to SMTP asynchronously), and only then assert.
    await expect.poll(() => messagesTo(AUTH_CATCHER, user.email), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
    await expect.poll(() => messagesTo(APP_CATCHER, user.email), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(await messagesTo(AUTH_CATCHER, user.email)).toBe(1); // control only
    expect(await messagesTo(APP_CATCHER, user.email)).toBe(1); // control only
  });

  it("control of the catcher: a real Supabase recovery email IS captured by the same query", async () => {
    const user = await newUser();
    const { error } = await anonClient().auth.resetPasswordForEmail(user.email);
    expect(error).toBeNull();
    await expect.poll(() => messagesTo(AUTH_CATCHER, user.email), { timeout: 10_000 }).toBe(1);
  });
});

describe("H2: unknown address", () => {
  it("answers user_not_found and creates no user (a known address is the control)", async () => {
    const known = await newUser();
    const unknown = uniqueEmail("ghost");

    const control = await generate(known.email);
    const result = await generate(unknown);

    expect(control.error).toBeNull();
    expect(result.error).not.toBeNull();
    expect(result.error?.code).toBe("user_not_found");
    expect(await userCount(unknown)).toBe(0);
    expect(await userCount(known.email)).toBe(1); // the same search does find an existing one
  });
});

describe("H3: the token works once", () => {
  it("accepts the first verifyOtp and refuses the second", async () => {
    const user = await newUser();
    const token = await hashedToken(user.email);

    const first = await verifies(token);
    const second = await verifies(token);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
  });
});

describe("H4: a new link cancels the previous one", () => {
  it("refuses the first token and accepts the second", async () => {
    const user = await newUser();
    const first = await hashedToken(user.email);
    const second = await hashedToken(user.email);

    expect(second).not.toBe(first);
    expect((await verifies(first)).ok).toBe(false);
    expect((await verifies(second)).ok).toBe(true); // control: the newest link works
  });
});

describe("H5: the link expires after otp_expiry (3600 s)", () => {
  it("accepts an untouched link and refuses one aged by 61 minutes (both dates moved)", async () => {
    const aged = await newUser();
    const fresh = await newUser();
    const agedToken = await hashedToken(aged.email);
    const freshToken = await hashedToken(fresh.email);

    sql(
      `update auth.users set recovery_sent_at = now() - interval '61 minutes' where id = '${aged.id}'; ` +
        `update auth.one_time_tokens set created_at = now() - interval '61 minutes', updated_at = now() - interval '61 minutes' where user_id = '${aged.id}'`,
    );

    expect((await verifies(freshToken)).ok).toBe(true); // control: not moved, accepted
    const result = await verifies(agedToken);
    expect(result.ok).toBe(false);
    expect(result.error?.message).toMatch(/expired|invalid/i);
  });
});

describe("H6: no Supabase rate limit on generateLink", () => {
  it("answers 6 calls in a row for one user, two of them within one second", async () => {
    const user = await newUser();

    const tokens: string[] = [];
    for (let i = 0; i < 6; i += 1) tokens.push(await hashedToken(user.email));
    // Two more at once: within the same second (local max_frequency is 1s, so a limit would show).
    const [a, b] = await Promise.all([hashedToken(user.email), hashedToken(user.email)]);

    expect(new Set([...tokens, a, b]).size).toBe(8); // every call gave a new token, none refused
    const last = [...tokens, a, b].at(-1) as string;
    const results = await Promise.all([a, b].map((t) => verifies(t)));
    expect(results.some((r) => r.ok)).toBe(true); // control: the newest of the two works
    expect(last).toBeTruthy();
  });
});
