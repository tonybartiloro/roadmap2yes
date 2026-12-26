import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanPayment, PlanTask } from "@/domain/reminders";
import type { EmailMessage, EmailSender } from "@/lib/email";
import { resendInvite, type InviteDeps } from "@/features/invitations/service";
import { runDailyJob } from "@/features/jobs/run-daily-job";
import type { JobDb, JobRecipient, WeddingJobData } from "@/features/jobs/types";

/**
 * AC14, B1 (FEAT-2026-020): what `deliverInvite` (through `resendInvite`) and `runDailyJob` hand to
 * the sender today, with every missing-name fallback ("Il tuo partner", "a te", "chi organizza con
 * te"). Captured before the callers read stored texts; compared with `fs` and `toBe` against
 * committed files. No snapshot API, no `-u`, no writer here. Only the HTML was regenerated, by FEAT-2026-039
 * (new header and footer).
 */
const SITE = "https://app.example.test";
const DIR = join(__dirname, "files", "callers");

function golden(name: string, messages: readonly EmailMessage[]): void {
  const expected = readFileSync(join(DIR, `${name}.json`), "utf8");
  expect(JSON.stringify(messages, null, 2) + "\n").toBe(expected);
}

class FakeSender implements EmailSender {
  readonly transport = "smtp" as const;
  sent: EmailMessage[] = [];
  async send(message: EmailMessage) {
    this.sent.push(message);
    return { ok: true as const };
  }
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
  vi.stubEnv("EMAIL_LINK_SECRET", "golden-test-link-secret-0123456789abcdef");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// ------------------------------------------------------------------------------ invitation

type PartnerRow = {
  slot: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  label: string | null;
  user_id: string | null;
};
const partner = (slot: "A" | "B", extra: Partial<PartnerRow> = {}): PartnerRow => ({
  slot,
  email: `${slot.toLowerCase()}@example.test`,
  first_name: null,
  last_name: null,
  label: null,
  user_id: null,
  ...extra,
});

/** Just enough of the cookie client: the two reads and the `rotate_invitation` RPC. */
function fakeClient(partners: PartnerRow[], expiresAt: string | null): SupabaseClient {
  const rows = (table: string) =>
    table === "wedding_partners"
      ? partners
      : [{ id: "inv-1", email: "b@example.test", method: "email" }];
  const from = (table: string) => {
    const chain = {
      select: () => chain,
      is: () => chain,
      limit: () => chain,
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: rows(table), error: null }).then(resolve),
    };
    return chain;
  };
  const rpc = async () => ({ data: expiresAt ? { expires_at: expiresAt } : {}, error: null });
  return { from, rpc } as unknown as SupabaseClient;
}

async function invite(
  partners: PartnerRow[],
  options: { expiresAt?: string | null; themeId?: string } = {},
): Promise<EmailMessage[]> {
  const sender = new FakeSender();
  const deps: InviteDeps = {
    emailOn: true,
    sender,
    siteUrl: SITE,
    ...(options.themeId ? { themeId: options.themeId } : {}),
    newToken: () => ({ token: "Tok-en_0123456789", hash: "\\xabcdef" }),
    now: () => new Date("2027-03-10T10:00:00Z"),
  };
  const expiresAt = options.expiresAt === undefined ? "2027-03-17T10:00:00Z" : options.expiresAt;
  const result = await resendInvite(fakeClient(partners, expiresAt), deps, "inv-1");
  expect(result).toMatchObject({ ok: true, delivery: "sent" });
  return sender.sent;
}

describe("golden: invitation as handed to the sender", () => {
  it("both names present", async () => {
    golden(
      "invite-both-named",
      await invite([partner("A", { first_name: "Anna" }), partner("B", { first_name: "Luca" })]),
    );
  });
  it("invitee without a name", async () => {
    golden(
      "invite-invitee-unnamed",
      await invite([partner("A", { first_name: "Anna" }), partner("B")]),
    );
  });
  it("inviter without a name or a label: 'Il tuo partner'", async () => {
    golden(
      "invite-inviter-fallback",
      await invite([partner("A"), partner("B", { first_name: "Luca" })]),
    );
  });
  it("no partner rows at all", async () => {
    golden("invite-no-rows", await invite([]));
  });
  it("labels instead of first names", async () => {
    golden(
      "invite-labels",
      await invite([partner("A", { label: "Sposa" }), partner("B", { label: "Sposo" })]),
    );
  });
  it("no expiry from the database: now + 7 days, different theme", async () => {
    golden(
      "invite-no-expiry-theme",
      await invite([partner("A", { first_name: "Anna" }), partner("B", { first_name: "Luca" })], {
        expiresAt: null,
        themeId: "boho",
      }),
    );
  });
  it("special characters in the names", async () => {
    golden(
      "invite-special",
      await invite([
        partner("A", { first_name: `Anna <b>&"x"</b>` }),
        partner("B", { first_name: "Luca 'L'\nRossi" }),
      ]),
    );
  });
});

// ----------------------------------------------------------------------------- daily job

const WED = "2027-03-10T10:00:00Z"; // Wednesday: reminders and the digest catch-up day

function member(slot: "A" | "B", extra: Partial<JobRecipient> = {}): JobRecipient {
  return {
    weddingId: "w1",
    userId: `user-${slot}`,
    slot,
    email: `${slot.toLowerCase()}@example.test`,
    firstName: null,
    label: null,
    remindersEnabled: true,
    digestEnabled: true,
    ...extra,
  };
}

const jobTask = (id: string, dueDate: string, extra: Partial<PlanTask> = {}): PlanTask => ({
  id,
  title: `Compito ${id}`,
  dueDate: dueDate as PlanTask["dueDate"],
  status: "todo",
  assignee: "both",
  remindersEnabled: true,
  deletedAt: null,
  ...extra,
});

const payment: PlanPayment = {
  id: "p1",
  description: "Acconto fotografo",
  amountCents: 150000,
  dueDate: "2027-03-12" as PlanPayment["dueDate"],
  paid: false,
  deletedAt: null,
  itemDeleted: false,
  itemStatus: "agreed",
  kind: "deposit",
  supplierName: null,
};

/** Both partners act on the 9th: each one's digest carries the other's news. */
const events: WeddingJobData["decisionEvents"] = [
  { id: 1, at: "2027-03-09T08:00:00Z", kind: "chosen", actorId: "user-B", decisionKey: "location" },
  { id: 2, at: "2027-03-09T09:00:00Z", kind: "chosen", actorId: "user-A", decisionKey: "date" },
];

async function job(
  members: JobRecipient[],
  data: Partial<WeddingJobData>,
  people = members.map((m) => ({ userId: m.userId, firstName: m.firstName, label: m.label })),
): Promise<EmailMessage[]> {
  let claim = 0;
  const db: JobDb = {
    syncTimeline: async () => 1,
    recordHeartbeat: async () => undefined,
    recipients: async () => members,
    loadWeddingData: async () => ({
      tasks: [],
      payments: [],
      dateDecided: true,
      dueChangedOn: new Map(),
      people,
      audit: [],
      decisionEvents: events,
      ...data,
    }),
    doneItemKeys: async () => [],
    claim: async () => ({ status: "claimed", id: ++claim }),
    markSent: async () => undefined,
    fail: async () => undefined,
    quotaStatus: async () => ({ sentToday: 0, sentMonth: 0, skippedToday: 0, skippedMonth: 0 }),
  };
  const sender = new FakeSender();
  const summary = await runDailyJob({
    clock: { now: () => new Date(WED) },
    sender,
    db,
    caps: { daily: 50, monthly: 1500 },
    emailEnabled: true,
    siteUrl: SITE,
  });
  expect(summary).toMatchObject({ ok: true, errors: 0 });
  return sender.sent;
}

const dueSoon = [jobTask("t1", "2027-03-14"), jobTask("t2", "2027-03-10")];

describe("golden: daily job as handed to the sender", () => {
  it("both names present, theme set, payment due", async () => {
    golden(
      "job-both-named",
      await job([member("A", { firstName: "Anna" }), member("B", { firstName: "Luca" })], {
        tasks: dueSoon,
        payments: [payment],
        themeId: "boho",
      }),
    );
  });
  it("members without a name: 'a te' and the partner fallbacks", async () => {
    golden(
      "job-unnamed",
      await job([member("A"), member("B")], { tasks: dueSoon, payments: [payment] }),
    );
  });
  it("labels instead of first names", async () => {
    golden(
      "job-labels",
      await job([member("A", { label: "Sposa" }), member("B", { label: "Sposo" })], {
        tasks: dueSoon,
      }),
    );
  });
  it("partner not among the people: 'chi organizza con te'", async () => {
    const a = member("A", { firstName: "Anna" });
    golden(
      "job-partner-missing",
      await job([a], { tasks: dueSoon }, [{ userId: a.userId, firstName: "Anna", label: null }]),
    );
  });
  it("undecided date ('data provvisoria') and more than 5 rows", async () => {
    golden(
      "job-provisional-many",
      await job([member("A", { firstName: "Anna" })], {
        dateDecided: false,
        tasks: [
          ...Array.from({ length: 7 }, (_, i) => jobTask(`s${i + 1}`, "2027-03-13")),
          ...Array.from({ length: 6 }, (_, i) => jobTask(`o${i + 1}`, "2027-03-10")),
          jobTask("late", "2027-03-02"),
        ],
      }),
    );
  });
  it("special characters in names and titles", async () => {
    golden(
      "job-special",
      await job(
        [member("A", { firstName: `Anna <b>&"x"</b>` }), member("B", { firstName: "Luca 'L'" })],
        { tasks: [jobTask("x", "2027-03-10", { title: `Fiori <i>& "rose"` })] },
      ),
    );
  });
});
