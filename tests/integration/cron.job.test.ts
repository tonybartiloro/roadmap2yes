import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { EmailMessage, EmailSender, EmailSendResult } from "@/lib/email";
import { addDays, todayInRome, type PlainDate } from "@/lib/dates/plain-date";
import { isoWeekday } from "@/domain/reminders";
import { APPROVED_THEME_IDS } from "@/themes/approved";
import { runDailyJob } from "@/features/jobs/run-daily-job";
import { createSupabaseJobDb } from "@/features/jobs/supabase-job-db";
import type { JobDb } from "@/features/jobs/types";
import { sql } from "../acceptance/support/sql";
import {
  addPartnerB,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  type TestWedding,
} from "../support/supabase";

/**
 * T16: the daily job against the REAL local database (ledger functions, RLS-free service key,
 * audit log) with a fake email sender. Every test runs on a random day in 2040-2094 so ledger rows,
 * caps (counted per UTC day) and batch keys never collide with other tests or earlier runs; the
 * job is scoped to the weddings of the test (`scopedDb`) so leftovers cannot add noise.
 */

const SITE = "https://app.example.test";
const service = serviceClient();
const BIG_CAPS = { daily: 100_000, monthly: 100_000 };

/** A random day with an ISO weekday in `weekdays`, at 10:00 UTC (same Rome date). */
function freshDay(weekdays: readonly number[]): { today: PlainDate; now: Date } {
  for (;;) {
    const today = addDays("2040-01-01", Math.floor(Math.random() * 19_000));
    if (weekdays.includes(isoWeekday(today))) return { today, now: new Date(`${today}T10:00:00Z`) };
  }
}
// Thu-Sat: no digest that day, nor on the next one (Fri-Sun), so "next day" runs stay reminder-only.
const REMINDER_DAYS = [4, 5, 6];

class CaptureSender implements EmailSender {
  readonly transport = "smtp" as const;
  /** Every call, including the failed ones. */
  attempts: EmailMessage[] = [];
  /** Only the calls that succeeded. */
  sent: EmailMessage[] = [];
  outcomes: EmailSendResult[] = [];
  async send(message: EmailMessage): Promise<EmailSendResult> {
    this.attempts.push(message);
    const outcome = this.outcomes.shift() ?? { ok: true as const };
    if (outcome.ok) this.sent.push(message);
    return outcome;
  }
  to(email: string): EmailMessage[] {
    return this.sent.filter((m) => m.to === email);
  }
}

function scopedDb(weddingIds: string[], overrides: Partial<JobDb> = {}): JobDb {
  const base = createSupabaseJobDb(service);
  const ids = new Set(weddingIds);
  return {
    ...base,
    recipients: async () => (await base.recipients()).filter((r) => ids.has(r.weddingId)),
    ...overrides,
  };
}

function job(
  now: Date,
  sender: EmailSender,
  db: JobDb,
  extra: { caps?: { daily: number; monthly: number }; emailEnabled?: boolean } = {},
) {
  return runDailyJob({
    clock: { now: () => now },
    sender,
    db,
    caps: extra.caps ?? BIG_CAPS,
    emailEnabled: extra.emailEnabled ?? true,
    siteUrl: SITE,
  });
}

async function addTask(
  weddingId: string,
  title: string,
  due: PlainDate | null,
  extra: { assignee?: "both" | "A" | "B"; reminders?: boolean } = {},
): Promise<string> {
  const { data, error } = await service
    .from("tasks")
    .insert({
      wedding_id: weddingId,
      title,
      due_date: due,
      assignee: extra.assignee ?? "both",
      reminders_enabled: extra.reminders ?? true,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`addTask failed: ${error?.message}`);
  return data.id;
}

async function ledger(userIds: string[]) {
  const { data, error } = await service
    .from("notification_log")
    .select("user_id, kind, batch_key, status, attempts, item_keys")
    .in("user_id", userIds);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/**
 * `memberships.created_at` is immutable, and the test clock lives in 2040+: this pretends the
 * partner joined on `day` (the real value is checked separately against the real membership date).
 */
function joinedOn(weddingIds: string[], userId: string, day: PlainDate): JobDb {
  const base = scopedDb(weddingIds);
  return {
    ...base,
    recipients: async () =>
      (await base.recipients()).map((r) => (r.userId === userId ? { ...r, joinedOn: day } : r)),
  };
}

beforeAll(() => {
  vi.stubEnv("EMAIL_LINK_SECRET", "integration-test-link-secret-0123456789");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** A generated task whose fact can be turned on and off with the rite of the wedding (FEAT-2026-036). */
async function addRiteTask(weddingId: string, due: PlainDate): Promise<void> {
  sql(
    `insert into public.tasks (wedding_id, title, due_date, source, template_key, template_version) values ('${weddingId}', 'Chiuso dalle app', '${due}', 'template', 'scegli-il-rito', 1)`,
  );
  sql(`update public.weddings set rite = 'civile' where id = '${weddingId}'`);
}

describe("daily job: tasks closed by the app (FEAT-2026-036, AC7)", () => {
  const titles = (sender: CaptureSender) => sender.sent.map((m) => m.text).join("\n");

  it("no reminder for them; reopened, they are back by the usual rules", async () => {
    const w = await createWedding();
    const { today, now } = freshDay(REMINDER_DAYS);
    await addTask(w.weddingId, "Ancora aperto", addDays(today, 3));
    await addRiteTask(w.weddingId, addDays(today, 3));

    const sender = new CaptureSender();
    await job(now, sender, scopedDb([w.weddingId]));
    expect(titles(sender)).toContain("Ancora aperto");
    expect(titles(sender)).not.toContain("Chiuso dalle app");

    sql(`update public.tasks set keep_open = true where wedding_id = '${w.weddingId}'`);
    const again = new CaptureSender();
    await job(new Date(now.getTime() + 24 * 3600 * 1000), again, scopedDb([w.weddingId]));
    expect(titles(again)).toContain("Chiuso dalle app");
  });

  it("if the check fails the email leaves as before, and only the code is logged", async () => {
    const w = await createWedding();
    const { today, now } = freshDay(REMINDER_DAYS);
    await addRiteTask(w.weddingId, addDays(today, 3));
    const failing = new Proxy(service, {
      get(target, property) {
        if (property === "rpc") {
          return (name: string, args: never) =>
            name === "auto_done_tasks"
              ? Promise.resolve({
                  data: null,
                  error: { code: "XX000", message: "Chiuso dalle app" },
                })
              : target.rpc(name as never, args);
        }
        const value = Reflect.get(target, property) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const base = createSupabaseJobDb(failing);
    const db = scopedDb([w.weddingId], { loadWeddingData: base.loadWeddingData });

    const sender = new CaptureSender();
    await job(now, sender, db);
    expect(titles(sender)).toContain("Chiuso dalle app");
    expect(console.error).toHaveBeenCalledWith(
      "[daily-job] reading the tasks closed by the app failed: XX000",
    );
  });
});

describe("daily job: reminders against the real ledger (AC50, AC53)", () => {
  it("sends one grouped email per user, by assignee, and records it as sent", async () => {
    const w = await createWedding();
    const b = await addPartnerB(w);
    const { today, now } = freshDay(REMINDER_DAYS);
    await addTask(w.weddingId, "Per entrambi", addDays(today, 3));
    await addTask(w.weddingId, "Solo A", addDays(today, 3), { assignee: "A" });
    await addTask(w.weddingId, "Solo B", addDays(today, 3), { assignee: "B" });
    await addTask(w.weddingId, "Scade oggi", today);
    await addTask(w.weddingId, "Troppo lontano", addDays(today, 8));
    await addTask(w.weddingId, "Spento", addDays(today, 3), { reminders: false });

    const sender = new CaptureSender();
    const summary = await job(now, sender, scopedDb([w.weddingId]));

    expect(summary.ok).toBe(true);
    expect(summary.reminders.sent).toBe(2);
    const toA = sender.to(w.founder.email);
    const toB = sender.to(b.user.email);
    expect(toA).toHaveLength(1);
    expect(toB).toHaveLength(1);
    expect(toA[0]?.html).toContain("Per entrambi");
    expect(toA[0]?.html).toContain("Solo A");
    expect(toA[0]?.html).toContain("Scade oggi");
    expect(toA[0]?.html).not.toContain("Solo B");
    expect(toB[0]?.html).toContain("Solo B");
    expect(toB[0]?.html).not.toContain("Solo A");
    for (const html of [toA[0]!.html, toB[0]!.html]) {
      expect(html).not.toContain("Troppo lontano");
      expect(html).not.toContain("Spento");
    }
    expect(toA[0]?.idempotencyKey).toBe(`reminder:${w.founder.id}:${today}`);

    const rows = await ledger([w.founder.id, b.user.id]);
    expect(rows).toHaveLength(2);
    expect(
      rows.every((r) => r.status === "sent" && r.kind === "reminder" && r.attempts === 1),
    ).toBe(true);
  });

  it("two runs on the same day send once; two OVERLAPPING runs send once", async () => {
    const w = await createWedding();
    const b = await addPartnerB(w);
    const { today, now } = freshDay(REMINDER_DAYS);
    await addTask(w.weddingId, "Una volta sola", addDays(today, 2));
    expect(b.user.email).toBeTruthy();
    const db = scopedDb([w.weddingId]);

    const sender = new CaptureSender();
    await job(now, sender, db);
    await job(new Date(now.getTime() + 3_600_000), sender, db);
    expect(sender.sent).toHaveLength(2);

    // a different day with the same window: still nothing new for the same items
    const overlap = freshDay(REMINDER_DAYS);
    await addTask(w.weddingId, "Per la corsa", addDays(overlap.today, 2));
    const s1 = new CaptureSender();
    const s2 = new CaptureSender();
    await Promise.all([job(overlap.now, s1, db), job(overlap.now, s2, db)]);
    const total = [...s1.sent, ...s2.sent].filter((m) => m.html.includes("Per la corsa"));
    expect(total.map((m) => m.to).sort()).toEqual([b.user.email, w.founder.email].sort());
  });

  it("does not send the 7-day reminder again the next day", async () => {
    const w = await createWedding();
    const { today, now } = freshDay([4, 5, 6]);
    await addTask(w.weddingId, "Tra qualche giorno", addDays(today, 5));
    const db = scopedDb([w.weddingId]);
    const sender = new CaptureSender();
    await job(now, sender, db);
    await job(new Date(now.getTime() + 86_400_000), sender, db);
    expect(sender.sent).toHaveLength(1);
  });

  it("never reminds when emails are off: no claim, heartbeat yes; switching on replays nothing", async () => {
    const w = await createWedding();
    const { today, now } = freshDay(REMINDER_DAYS);
    await addTask(w.weddingId, "Ieri", addDays(today, -1));
    await addTask(w.weddingId, "Oggi", today);
    const db = scopedDb([w.weddingId]);
    const sender = new CaptureSender();

    const before = await service.from("heartbeats").select("id").eq("source", "daily_job");
    const off = await job(now, sender, db, { emailEnabled: false });
    expect(off.emailEnabled).toBe(false);
    expect(sender.attempts).toHaveLength(0);
    expect(await ledger([w.founder.id])).toHaveLength(0);
    const after = await service
      .from("heartbeats")
      .select("details, ran_at")
      .eq("source", "daily_job")
      .order("ran_at", { ascending: false })
      .limit(1);
    expect(after.data?.[0]?.details).toMatchObject({ ok: true, email_enabled: false });
    expect(
      (await service.from("heartbeats").select("id").eq("source", "daily_job")).data?.length,
    ).toBe((before.data?.length ?? 0) + 1);

    // emails on the next day: only what the window includes that day, nothing from the past
    await job(new Date(now.getTime() + 86_400_000), sender, db);
    expect(sender.sent).toHaveLength(0);
  });

  it("respects the per-user opt-out: no claim at all (AC52)", async () => {
    const w = await createWedding();
    const b = await addPartnerB(w);
    const { today, now } = freshDay(REMINDER_DAYS);
    await addTask(w.weddingId, "Per due", addDays(today, 2));
    const { error } = await service
      .from("notification_preferences")
      .insert({ user_id: b.user.id, wedding_id: w.weddingId, reminders_enabled: false });
    expect(error).toBeNull();

    const sender = new CaptureSender();
    await job(now, sender, scopedDb([w.weddingId]));
    expect(sender.to(w.founder.email)).toHaveLength(1);
    expect(sender.to(b.user.email)).toHaveLength(0);
    expect(await ledger([b.user.id])).toHaveLength(0);
  });

  it("a partner who never logged in gets nothing; after the first login no catch-up (D44)", async () => {
    const w = await createWedding();
    const bUser = await createUser();
    const invited = await w.founderClient.rpc("upsert_partner_b", { p_email: bUser.email });
    expect(invited.error).toBeNull();
    const invitation = await w.founderClient.rpc("create_invitation", {
      p_email: bUser.email,
      p_method: "code",
      p_invitee_user_id: bUser.id,
    });
    expect(invitation.error).toBeNull();

    const { today, now } = freshDay(REMINDER_DAYS);
    await addTask(w.weddingId, "Condiviso", addDays(today, 3));
    await addTask(w.weddingId, "Di B", addDays(today, 3), { assignee: "B" });

    const sender = new CaptureSender();
    await job(now, sender, scopedDb([w.weddingId]));
    expect(sender.to(bUser.email)).toHaveLength(0);
    expect(sender.to(w.founder.email)).toHaveLength(1);
    expect(sender.to(w.founder.email)[0]?.html).toContain("Condiviso");
    expect(sender.to(w.founder.email)[0]?.html).not.toContain("Di B");
    expect(await ledger([bUser.id])).toHaveLength(0);

    // B logs in; the membership dates from the day after the window opened for these tasks
    const client = await signInAs(bUser);
    const accepted = await client.rpc("accept_pending_invitation");
    expect(accepted.data).toBe("ok");
    const next = addDays(today, 1);
    const recipients = await scopedDb([w.weddingId]).recipients();
    expect(recipients.find((r) => r.userId === bUser.id)?.joinedOn).toBe(todayInRome(new Date()));
    await addTask(w.weddingId, "Scade presto", addDays(next, 0), { assignee: "B" });
    const later = new CaptureSender();
    await job(new Date(`${next}T10:00:00Z`), later, joinedOn([w.weddingId], bUser.id, next));
    const toB = later.to(bUser.email);
    expect(toB).toHaveLength(1);
    expect(toB[0]?.html).toContain("Scade presto"); // due today: always
    expect(toB[0]?.html).not.toContain("Di B"); // its 7-day window opened before B joined
  });

  it("40 tasks moved into the window still make one email per user", async () => {
    const w = await createWedding();
    const { today, now } = freshDay(REMINDER_DAYS);
    const { error } = await service.from("tasks").insert(
      Array.from({ length: 40 }, (_, i) => ({
        wedding_id: w.weddingId,
        title: `Spostato ${i}`,
        due_date: addDays(today, 4),
      })),
    );
    expect(error).toBeNull();
    const sender = new CaptureSender();
    await job(now, sender, scopedDb([w.weddingId]));
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]?.html).toContain("e altri 35");
  });

  it("no 7-day reminder for a date set or changed inside the window (D38)", async () => {
    const w = await createWedding();
    const today = todayInRome(new Date());
    const now = new Date();
    // inserted today with a date 3 days away: the window opened before the date existed
    await addTask(w.weddingId, "Impostata dentro", addDays(today, 3));
    // created far away, then moved inside the window
    const moved = await addTask(w.weddingId, "Spostata dentro", addDays(today, 40));
    const upd = await service
      .from("tasks")
      .update({ due_date: addDays(today, 2) })
      .eq("id", moved);
    expect(upd.error).toBeNull();
    const sender = new CaptureSender();
    await job(now, sender, scopedDb([w.weddingId]));
    const reminders = sender.sent.filter((m) => m.idempotencyKey?.startsWith("reminder:"));
    expect(reminders).toHaveLength(0);
  });
});

describe("daily job: failures and resume (AC53)", () => {
  async function singleUser(): Promise<{ w: TestWedding; today: PlainDate; now: Date }> {
    const w = await createWedding();
    const { today, now } = freshDay(REMINDER_DAYS);
    await addTask(w.weddingId, "Da ricordare", addDays(today, 2));
    return { w, today, now };
  }

  it("a failed send is resumed with the SAME batch key and ends as sent, once", async () => {
    const { w, today, now } = await singleUser();
    const db = scopedDb([w.weddingId]);
    const sender = new CaptureSender();
    sender.outcomes = [{ ok: false, error: "provider_5xx", retryable: true }];

    const first = await job(now, sender, db);
    expect(first.ok).toBe(false);
    expect((await ledger([w.founder.id]))[0]).toMatchObject({ status: "failed", attempts: 1 });

    const second = await job(new Date(now.getTime() + 600_000), sender, db);
    expect(second.ok).toBe(true);
    expect(sender.attempts.map((m) => m.idempotencyKey)).toEqual([
      `reminder:${w.founder.id}:${today}`,
      `reminder:${w.founder.id}:${today}`,
    ]);
    expect(sender.sent).toHaveLength(1);
    expect((await ledger([w.founder.id]))[0]).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("an error after the send and before 'sent' resumes after the claim expires, with the same key", async () => {
    const { w, today, now } = await singleUser();
    const crashing = scopedDb([w.weddingId], {
      markSent: async () => {
        throw new Error("connection lost");
      },
    });
    const sender = new CaptureSender();
    const first = await job(now, sender, crashing);
    expect(first.ok).toBe(false);
    expect((await ledger([w.founder.id]))[0]).toMatchObject({ status: "claimed" });

    // inside the 15 minutes nobody resumes it
    const early = await job(new Date(now.getTime() + 5 * 60_000), sender, scopedDb([w.weddingId]));
    expect(early.reminders.skippedOther).toBe(1);
    expect(sender.attempts).toHaveLength(1);

    await job(new Date(now.getTime() + 20 * 60_000), sender, scopedDb([w.weddingId]));
    expect(sender.attempts.map((m) => m.idempotencyKey)).toEqual([
      `reminder:${w.founder.id}:${today}`,
      `reminder:${w.founder.id}:${today}`,
    ]);
    expect((await ledger([w.founder.id]))[0]).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("an error before the claim (no unsubscribe secret) claims nothing and fails the run", async () => {
    const { w, now } = await singleUser();
    vi.stubEnv("EMAIL_LINK_SECRET", "");
    try {
      const sender = new CaptureSender();
      const summary = await job(now, sender, scopedDb([w.weddingId]));
      expect(summary.ok).toBe(false);
      expect(summary.errors).toBe(1);
      expect(sender.attempts).toHaveLength(0);
      expect(await ledger([w.founder.id])).toHaveLength(0);
    } finally {
      vi.stubEnv("EMAIL_LINK_SECRET", "integration-test-link-secret-0123456789");
    }
  });
});

describe("daily job: caps and quota flag (AC53)", () => {
  it("over the daily cap: skipped_quota row, flag in summary and heartbeat; next day it is sent", async () => {
    const w1 = await createWedding();
    const w2 = await createWedding();
    const { today, now } = freshDay(REMINDER_DAYS);
    await addTask(w1.weddingId, "Primo", addDays(today, 3));
    await addTask(w2.weddingId, "Secondo", addDays(today, 3));
    const db = scopedDb([w1.weddingId, w2.weddingId]);
    // Earlier runs may already have rows on this UTC day: the cap leaves room for exactly one more.
    const quota = await createSupabaseJobDb(service).quotaStatus(now);
    const caps = { daily: quota.sentToday + 1, monthly: 100_000 };

    const sender = new CaptureSender();
    const summary = await job(now, sender, db, { caps });
    expect(summary.reminders).toMatchObject({ sent: 1, skippedQuota: 1 });
    expect(summary.overQuota).toBe(true);
    expect(sender.sent).toHaveLength(1);

    const rows = await ledger([w1.founder.id, w2.founder.id]);
    expect(rows.map((r) => r.status).sort()).toEqual(["sent", "skipped_quota"]);
    const heartbeat = await service
      .from("heartbeats")
      .select("details")
      .eq("source", "daily_job")
      .order("ran_at", { ascending: false })
      .limit(1);
    expect(heartbeat.data?.[0]?.details).toMatchObject({ over_quota: true });

    const next = await job(new Date(now.getTime() + 86_400_000), sender, db, { caps });
    expect(next.reminders.sent).toBe(1);
    expect(sender.sent.map((m) => m.to).sort()).toEqual(
      [w1.founder.email, w2.founder.email].sort(),
    );
  });
});

describe("daily job: logo theme in the emails (AC5)", () => {
  const theme = APPROVED_THEME_IDS.find((t) => t !== "giardino")!;
  const logo = (id: string) => `/brand/email/logo-${id}.png`;
  const setTheme = async (weddingId: string, id: string) => {
    const { error } = await service.from("weddings").update({ theme_id: id }).eq("id", weddingId);
    if (error) throw new Error(`setTheme failed: ${error.message}`);
  };

  it("reminder emails carry the logo of the wedding's own theme, Giardino by default", async () => {
    const themed = await createWedding();
    const plain = await createWedding();
    await setTheme(themed.weddingId, theme);
    const { today, now } = freshDay(REMINDER_DAYS);
    await addTask(themed.weddingId, "Con tema", addDays(today, 3));
    await addTask(plain.weddingId, "Senza tema", addDays(today, 3));
    const sender = new CaptureSender();
    await job(now, sender, scopedDb([themed.weddingId, plain.weddingId]));
    expect(sender.to(themed.founder.email)[0]?.html).toContain(logo(theme));
    expect(sender.to(plain.founder.email)[0]?.html).toContain(logo("giardino"));
  });

  it("the Monday digest carries the logo of the wedding's own theme", async () => {
    const w = await createWedding();
    await setTheme(w.weddingId, theme);
    const monday = freshDay([1]);
    await addTask(w.weddingId, "In ritardo", addDays(monday.today, -5));
    const sender = new CaptureSender();
    await job(monday.now, sender, scopedDb([w.weddingId]));
    const digest = sender.sent.find((m) => m.idempotencyKey?.startsWith("digest:"));
    expect(digest?.html).toContain(logo(theme));
  });
});

describe("daily job: Monday digest (AC51, D41)", () => {
  it("is sent once per ISO week from Monday to Wednesday, with catch-up, and not from Thursday", async () => {
    const w = await createWedding();
    const monday = freshDay([1]);
    await addTask(w.weddingId, "In ritardo", addDays(monday.today, -5));
    const db = scopedDb([w.weddingId]);

    const sender = new CaptureSender();
    const digests = () => sender.sent.filter((m) => m.idempotencyKey?.startsWith("digest:"));

    await job(monday.now, sender, db);
    expect(digests()).toHaveLength(1);
    expect(digests()[0]?.html).toContain("da recuperare");
    expect(digests()[0]?.headers?.["List-Unsubscribe"]).toContain("tipo=digest");

    await job(new Date(monday.now.getTime() + 86_400_000), sender, db); // Tuesday
    await job(new Date(monday.now.getTime() + 2 * 86_400_000), sender, db); // Wednesday
    expect(digests()).toHaveLength(1);

    await job(new Date(monday.now.getTime() + 3 * 86_400_000), sender, db); // Thursday
    expect(digests()).toHaveLength(1);

    await job(new Date(monday.now.getTime() + 7 * 86_400_000), sender, db); // next Monday
    expect(digests()).toHaveLength(2);
  });

  it("catches up on Wednesday when Monday never ran, and stays silent when there is nothing", async () => {
    const w = await createWedding();
    const wednesday = freshDay([3]);
    await addTask(w.weddingId, "Da recuperare", addDays(wednesday.today, -3));
    const empty = await createWedding();
    const sender = new CaptureSender();
    await job(wednesday.now, sender, scopedDb([w.weddingId, empty.weddingId]));
    expect(sender.to(w.founder.email)).toHaveLength(1);
    expect(sender.to(empty.founder.email)).toHaveLength(0);
    expect(await ledger([empty.founder.id])).toHaveLength(0);
  });

  it("respects the digest switch", async () => {
    const w = await createWedding();
    const monday = freshDay([1]);
    await addTask(w.weddingId, "In ritardo", addDays(monday.today, -5));
    const { error } = await service
      .from("notification_preferences")
      .insert({ user_id: w.founder.id, wedding_id: w.weddingId, digest_enabled: false });
    expect(error).toBeNull();
    const sender = new CaptureSender();
    await job(monday.now, sender, scopedDb([w.weddingId]));
    expect(sender.attempts).toHaveLength(0);
  });
});

describe("daily job: Monday digest, payments (FEAT-2026-034, AC10, BR8)", () => {
  it("names the supplier, leaves out cancelled items, and goes on without names when they cannot be read", async () => {
    const w = await createWedding();
    const monday = freshDay([1]);
    const founder = w.founderClient;
    const category = await founder
      .from("budget_categories")
      .insert({ wedding_id: w.weddingId, name: "Fiori" })
      .select("id")
      .single();
    const supplier = await founder
      .from("suppliers")
      .insert({ wedding_id: w.weddingId, name: "Fiorista Prova" })
      .select("id")
      .single();
    for (const [description, status, supplierId] of [
      ["Bouquet", "agreed", supplier.data!.id],
      ["Addobbi annullati", "cancelled", null],
    ] as const) {
      const item = await founder
        .from("budget_items")
        .insert({
          wedding_id: w.weddingId,
          category_id: category.data!.id,
          description,
          status,
          supplier_id: supplierId,
        })
        .select("id")
        .single();
      const paid = await founder.from("payments").insert({
        wedding_id: w.weddingId,
        item_id: item.data!.id,
        amount_cents: 10_000,
        due_date: addDays(monday.today, 3),
      });
      expect(paid.error).toBeNull();
    }

    const named = new CaptureSender();
    await job(monday.now, named, scopedDb([w.weddingId]));
    // the digest and, since AC13, the reminder of the payment three days away
    expect(named.sent).toHaveLength(2);
    const digest = named.sent.find((m) => m.idempotencyKey?.startsWith("digest:"))!;
    const reminder = named.sent.find((m) => m.idempotencyKey?.startsWith("reminder:"))!;
    expect(digest.text).toContain("Fiorista Prova, € 100");
    expect(reminder.text).toContain("Fiorista Prova: pagamento di € 100");
    for (const { text } of [digest, reminder]) {
      expect(text).not.toContain("Bouquet");
      expect(text).not.toContain("Addobbi annullati");
    }

    // The same Monday of another week: the read of the names fails.
    const unreadable = new Proxy(service, {
      get(target, prop) {
        if (prop === "from") {
          return (table: string) =>
            target.from((table === "suppliers" ? "missing_table" : table) as "tasks");
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const base = createSupabaseJobDb(unreadable);
    const unnamed = new CaptureSender();
    const nextWeek = new Date(monday.now.getTime() + 7 * 86_400_000);
    await job(nextWeek, unnamed, {
      ...base,
      recipients: async () => (await base.recipients()).filter((r) => r.weddingId === w.weddingId),
    });
    expect(unnamed.sent).toHaveLength(1);
    expect(unnamed.sent[0]!.text).toContain("Bouquet, € 100");
    expect(unnamed.sent[0]!.text).not.toContain("Fiorista Prova");
  });
});

describe("daily job: payment reminders (FEAT-2026-034, AC13)", () => {
  /** An agreed item with a supplier and one payment, written as a partner does. */
  async function addPayment(w: TestWedding, due: PlainDate): Promise<string> {
    const founder = w.founderClient;
    const category = await founder
      .from("budget_categories")
      .insert({ wedding_id: w.weddingId, name: `Fiori ${Math.random().toString(36).slice(2, 8)}` })
      .select("id")
      .single();
    const supplier = await founder
      .from("suppliers")
      .insert({ wedding_id: w.weddingId, name: "Fiori Prova" })
      .select("id")
      .single();
    const item = await founder
      .from("budget_items")
      .insert({
        wedding_id: w.weddingId,
        category_id: category.data!.id,
        description: "Bouquet",
        status: "agreed",
        supplier_id: supplier.data!.id,
      })
      .select("id")
      .single();
    const payment = await founder
      .from("payments")
      .insert({
        wedding_id: w.weddingId,
        item_id: item.data!.id,
        kind: "deposit",
        amount_cents: 30_000,
        due_date: due,
      })
      .select("id")
      .single();
    expect(payment.error).toBeNull();
    return payment.data!.id;
  }

  it("one email with tasks and payments to each partner, once a day; a new date is reminded again", async () => {
    const w = await createWedding();
    const b = await addPartnerB(w);
    // a Saturday: the run five days later is a Thursday, outside the digest (Mon-Wed)
    const { today, now } = freshDay([6]);
    await addTask(w.weddingId, "Scegliere le fedi", today);
    const id = await addPayment(w, addDays(today, 3));
    const db = scopedDb([w.weddingId]);

    const sender = new CaptureSender();
    await job(now, sender, db);
    await job(new Date(now.getTime() + 3_600_000), sender, db);
    expect(sender.sent).toHaveLength(2);
    for (const email of [w.founder.email, b.user.email]) {
      const [mail] = sender.to(email);
      expect(mail?.subject).toBe("Promemoria di oggi: 1 cosa da fare e 1 pagamento");
      expect(mail?.text).toContain("- Scegliere le fedi");
      expect(mail?.text).toContain("- Fiori Prova: acconto di € 300,");
    }
    const rows = await ledger([w.founder.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.item_keys).toContain(`payment_7d:${id}:${addDays(today, 3)}`);

    // the next day nothing again, then the date is moved (the audit log of the test is dated "now")
    const tomorrow = new Date(now.getTime() + 86_400_000);
    await job(tomorrow, sender, db);
    expect(sender.sent).toHaveLength(2);
    const moved = await w.founderClient
      .from("payments")
      .update({ due_date: addDays(today, 5) })
      .eq("id", id);
    expect(moved.error).toBeNull();
    await job(tomorrow, sender, db);
    await job(tomorrow, sender, db);
    expect(sender.sent).toHaveLength(4);
    expect(sender.sent[3]?.subject).toBe("Tra 7 giorni da pagare: Fiori Prova");
    expect(sender.sent[3]?.text).toContain("/budget/pagamenti");

    // paid: nothing on the day
    const paid = await w.founderClient.from("payments").update({ paid: true }).eq("id", id);
    expect(paid.error).toBeNull();
    await job(new Date(now.getTime() + 5 * 86_400_000), sender, db);
    expect(sender.sent).toHaveLength(4);
  });

  it("a date set inside the 7 days gets only the email of the day (from the audit log)", async () => {
    const w = await createWedding();
    const today = todayInRome(new Date());
    const id = await addPayment(w, addDays(today, 3));
    const sender = new CaptureSender();
    await job(new Date(), sender, scopedDb([w.weddingId]));
    const reminders = () => sender.sent.filter((m) => m.idempotencyKey?.startsWith("reminder:"));
    expect(reminders()).toHaveLength(0);

    const moved = await w.founderClient.from("payments").update({ due_date: today }).eq("id", id);
    expect(moved.error).toBeNull();
    await job(new Date(), sender, scopedDb([w.weddingId]));
    expect(reminders()).toHaveLength(1);
    expect(reminders()[0]?.subject).toBe("Oggi da pagare: Fiori Prova");
  });
});

describe("daily job: the wedding's saved texts (AC3, AC11, AC14)", () => {
  const unique = () => `Marker${Math.random().toString(36).slice(2, 10)}`;
  const loggedErrors = () => vi.mocked(console.error).mock.calls.flat().join("\n");
  const digestOf = (sender: CaptureSender) =>
    sender.sent.find((m) => m.idempotencyKey?.startsWith("digest:"));
  const reminderOf = (sender: CaptureSender) =>
    sender.sent.find((m) => m.idempotencyKey?.startsWith("reminder:"));

  /** A Monday with one overdue task (digest) and one due soon (reminder). */
  async function mondayWedding(w: TestWedding) {
    const monday = freshDay([1]);
    await addTask(w.weddingId, "In ritardo", addDays(monday.today, -5));
    await addTask(w.weddingId, "In arrivo", addDays(monday.today, 3));
    return monday;
  }

  /** The job over a service client whose `email_texts` read fails, or throws. */
  function brokenTextsDb(weddingId: string, mode: "error" | "throws"): JobDb {
    const client = new Proxy(service, {
      get(target, prop) {
        if (prop === "from") {
          return (table: string) => {
            if (table !== "email_texts") return target.from(table as "tasks");
            const chain: Record<string, unknown> = {};
            chain["select"] = () => chain;
            chain["eq"] = () => chain;
            chain["in"] = () =>
              mode === "throws"
                ? Promise.reject(new Error("down"))
                : Promise.resolve({ data: null, error: { code: "PGRST205", message: "none" } });
            return chain;
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const base = createSupabaseJobDb(client);
    return {
      ...base,
      recipients: async () => (await base.recipients()).filter((r) => r.weddingId === weddingId),
    };
  }

  it("reminder and digest use the saved texts", async () => {
    const w = await createWedding();
    const marker = unique();
    for (const row of [
      { kind: "reminder", greeting: `Ehi {nome} ${marker}`, body: `Corpo promemoria ${marker}` },
      { kind: "digest", subject: `Oggetto ${marker}`, body: `Corpo riepilogo ${marker}` },
    ]) {
      const saved = await w.founderClient
        .from("email_texts")
        .insert({ wedding_id: w.weddingId, ...row });
      expect(saved.error).toBeNull();
    }
    const monday = await mondayWedding(w);
    const sender = new CaptureSender();
    const summary = await job(monday.now, sender, scopedDb([w.weddingId]));
    expect(summary).toMatchObject({ ok: true, errors: 0 });
    expect(reminderOf(sender)?.html).toContain(`Corpo promemoria ${marker}`);
    expect(reminderOf(sender)?.html).toContain(marker);
    expect(digestOf(sender)?.subject).toBe(`Oggetto ${marker}`);
    expect(digestOf(sender)?.html).toContain(`Corpo riepilogo ${marker}`);
  });

  it("an invalid stored field gives the default, counts no error and never reaches the logs", async () => {
    const w = await createWedding();
    const sentinel = unique();
    vi.mocked(console.error).mockClear();
    sql(
      `begin; alter table public.email_texts disable trigger email_texts_0_check; ` +
        `insert into public.email_texts (wedding_id, kind, subject, body) values ` +
        `('${w.weddingId}', 'digest', '${sentinel}${"x".repeat(120)}', 'Corpo valido'), ` +
        `('${w.weddingId}', 'reminder', null, '${sentinel}{ignoto}'); ` +
        `alter table public.email_texts enable trigger email_texts_0_check; commit;`,
    );
    const monday = await mondayWedding(w);
    const sender = new CaptureSender();
    const summary = await job(monday.now, sender, scopedDb([w.weddingId]));
    expect(summary).toMatchObject({ ok: true, errors: 0 });
    expect(summary.reminders.failed + summary.digests.failed).toBe(0);
    expect(digestOf(sender)?.subject).toBe("Il tuo riepilogo della settimana");
    expect(digestOf(sender)?.html).toContain("Corpo valido");
    expect(reminderOf(sender)?.html).toContain("Ecco cosa scade.");
    expect(reminderOf(sender)?.html).not.toContain(sentinel);
    // Positive control: the log is seen, and it carries codes only.
    expect(loggedErrors()).toContain("[email-texts] invalid:digest.subject:too_long");
    expect(loggedErrors()).toContain("[email-texts] invalid:reminder.body:unknown_placeholder");
    expect(loggedErrors()).not.toContain(sentinel);
  });

  it.each(["error", "throws"] as const)(
    "a read that fails (%s) sends the defaults and is not a job error",
    async (mode) => {
      const w = await createWedding();
      const monday = await mondayWedding(w);
      const sender = new CaptureSender();
      const summary = await job(monday.now, sender, brokenTextsDb(w.weddingId, mode));
      expect(summary).toMatchObject({ ok: true, errors: 0 });
      expect(summary.reminders).toMatchObject({ sent: 1, failed: 0 });
      expect(summary.digests).toMatchObject({ sent: 1, failed: 0 });
      expect(digestOf(sender)?.subject).toBe("Il tuo riepilogo della settimana");
      expect(reminderOf(sender)?.html).toContain("Ecco cosa scade.");
    },
  );
});
