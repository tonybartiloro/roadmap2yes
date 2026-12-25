import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailKind } from "@/domain/email-texts";
import type { PlanPayment, PlanTask } from "@/domain/reminders";
import { PREVIEW_SAMPLE, renderPreview, stripHrefs } from "@/features/email-texts/preview";
import type { Draft } from "@/features/email-texts/types";
import { resendInvite, type InviteDeps } from "@/features/invitations/service";
import { runDailyJob } from "@/features/jobs/run-daily-job";
import type { JobDb, JobRecipient, WeddingJobData } from "@/features/jobs/types";
import type { EmailMessage, EmailSender } from "@/lib/email";
import { escapeHtml } from "@/lib/email/escape";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/email", () => ({ loadEmailService: vi.fn() }));
const { sendRecovery } = await import("@/features/auth/recovery");

/**
 * AC4, B11, QA-7 (FEAT-2026-020): the preview is the same email as the real send. A preview that calls the
 * renderer with data it prepares itself proves nothing about the CALLERS (name fallbacks, `singleLine`, the way the
 * saved row is read and cleaned). So each of the 4 editable emails goes through its REAL caller with a fake sender
 * (`resendInvite`, `runDailyJob` for the reminder and the digest, `sendRecovery`), fed with the very data of the
 * preview sample (Anna, Luca, the sample tasks, the sample payment), and its subject and HTML are compared with
 * `renderPreview` for the same texts, links aside (`stripHrefs`: the only declared difference, AC4).
 *
 * Three text cases per email: no saved text; custom texts (placeholders, a line break, HTML characters); one saved field
 * that breaks the rules (the caller falls back to the default of that field, the preview does the same and says so).
 * One declared difference besides the links: the news sentence of the digest, which the caller builds from a decision event
 * and the preview writes by hand; it is replaced in the preview before comparing (a datum, not a text rule).
 */
const SITE = "https://app.example.test";
const NOW = new Date("2027-03-08T10:00:00Z"); // a Monday: the digest window
const THEME = "boho";
const PLUS_7 = "2027-03-15";
const TODAY = "2027-03-08";

class FakeSender implements EmailSender {
  readonly transport = "smtp" as const;
  sent: EmailMessage[] = [];
  async send(message: EmailMessage) {
    this.sent.push(message);
    return { ok: true as const };
  }
}

type Fields = { subject: string | null; greeting: string | null; body: string | null };
type Case = { name: string; saved: Fields | null; invalid: string[] };

const toDraft = (kind: EmailKind, saved: Fields | null): Draft | undefined =>
  saved
    ? { subject: kind === "reminder" ? null : saved.subject, greeting: saved.greeting ?? "", body: saved.body ?? "" }
    : undefined;

const CUSTOM: Record<EmailKind, Fields> = {
  invite: {
    subject: "{partner} e {nome}: benvenuta!",
    greeting: "Ehi {nome},",
    body: "Prima riga con <b>tag</b> & \"virgolette\"\nSeconda riga, {partner} ti aspetta.",
  },
  reminder: { subject: null, greeting: "Ciao {nome}!", body: "Prima riga\nSeconda <i>riga</i> & altro" },
  digest: {
    subject: "Settimana di {nome} e {partner}",
    greeting: "Buon lunedì {nome},",
    body: "Una riga\nUn'altra <riga> & fine",
  },
  recovery: {
    subject: "Accesso per {nome}",
    greeting: "Ciao {nome},",
    body: "Riga uno\nRiga <due> & \"tre\"",
  },
};

/** The same custom texts, with the body broken by a web address: the field the caller and the preview both refuse. */
const BROKEN = (kind: EmailKind): Fields => ({ ...CUSTOM[kind], body: "Vai su https://sito.example.test ora" });

const cases = (kind: EmailKind): Case[] => [
  { name: "no saved text", saved: null, invalid: [] },
  { name: "custom texts", saved: CUSTOM[kind], invalid: [] },
  { name: "a saved field breaks the rules", saved: BROKEN(kind), invalid: ["body"] },
];

const row = (kind: EmailKind, saved: Fields | null) => (saved ? [{ kind, ...saved }] : []);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
  vi.stubEnv("EMAIL_LINK_SECRET", "parity-test-link-secret-0123456789abcdef");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** The preview of the same kind, texts and instant, with the links taken out of both sides. */
function previewOf(kind: EmailKind, saved: Fields | null) {
  const preview = renderPreview(kind, toDraft(kind, saved), { now: NOW, themeId: THEME });
  if (!preview.ok) throw new Error("preview failed");
  return preview;
}

/** The button's link is also printed under it (a fallback for mail programs): that address is a link, so it is not compared. */
const unlinked = (html: string) => html.replace(/(word-break:break-all">)[^<]*(<\/p>)/g, "$1<indirizzo>$2");

function same(sent: EmailMessage, preview: { subject: string; html: string }, swap?: [string, string]) {
  expect(sent.subject).toBe(preview.subject);
  const html = swap ? preview.html.replace(swap[0], swap[1]) : preview.html;
  if (swap) expect(preview.html).toContain(swap[0]); // the declared difference is really there
  expect(unlinked(stripHrefs(sent.html))).toBe(unlinked(html));
  expect(sent.html).toMatch(/word-break:break-all">https:\/\//); // control: the printed address is there to be skipped
  expect(sent.html).toContain("href="); // control: the real email does carry links, the preview does not
  expect(preview.html).not.toContain("href=");
}

// ------------------------------------------------------------------------------------ invite

type Partner = {
  slot: string;
  email: string;
  wedding_id: string;
  first_name: string | null;
  last_name: string | null;
  label: string | null;
  user_id: string | null;
};
const partners: Partner[] = [
  { slot: "A", email: "a@example.test", wedding_id: "w1", first_name: PREVIEW_SAMPLE.partner, last_name: null, label: null, user_id: null },
  { slot: "B", email: "b@example.test", wedding_id: "w1", first_name: PREVIEW_SAMPLE.recipient, last_name: null, label: null, user_id: null },
];

function inviteClient(saved: Fields | null): SupabaseClient {
  const from = (table: string) => {
    const rows = () =>
      table === "wedding_partners"
        ? partners
        : table === "email_texts"
          ? row("invite", saved)
          : [{ id: "inv-1", email: "b@example.test", method: "email" }];
    const chain = {
      select: () => chain,
      is: () => chain,
      eq: () => chain,
      in: () => chain,
      limit: () => chain,
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: rows(), error: null }).then(resolve),
    };
    return chain;
  };
  const rpc = async () => ({
    data: { expires_at: new Date(NOW.getTime() + 7 * 86_400_000).toISOString() },
    error: null,
  });
  return { from, rpc } as unknown as SupabaseClient;
}

describe("parity: invite through resendInvite", () => {
  for (const c of cases("invite")) {
    it(c.name, async () => {
      const sender = new FakeSender();
      const deps: InviteDeps = {
        emailOn: true,
        sender,
        siteUrl: SITE,
        themeId: THEME,
        newToken: () => ({ token: "Tok-en_0123456789", hash: "\\xabcdef" }),
        now: () => NOW,
      };
      const result = await resendInvite(inviteClient(c.saved), deps, "inv-1");
      expect(result).toMatchObject({ ok: true, delivery: "sent" });
      expect(sender.sent).toHaveLength(1);
      const preview = previewOf("invite", c.saved);
      expect(preview.invalid.map((i) => i.field)).toEqual(c.invalid);
      same(sender.sent[0]!, preview);
      if (c.invalid.length) expect(sender.sent[0]!.html).not.toContain("sito.example.test");
    });
  }
});

// ------------------------------------------------------------------------------- daily job

const member = (slot: "A" | "B", extra: Partial<JobRecipient> = {}): JobRecipient => ({
  weddingId: "w1",
  userId: `user-${slot}`,
  slot,
  email: `${slot.toLowerCase()}@example.test`,
  firstName: slot === "A" ? PREVIEW_SAMPLE.recipient : PREVIEW_SAMPLE.partner,
  label: null,
  remindersEnabled: false,
  digestEnabled: false,
  ...extra,
});

const task = (id: string, title: string, dueDate: string): PlanTask => ({
  id,
  title,
  dueDate: dueDate as PlanTask["dueDate"],
  status: "todo",
  assignee: "both",
  remindersEnabled: true,
  deletedAt: null,
});

const payment: PlanPayment = {
  id: "p1",
  description: PREVIEW_SAMPLE.payment.description,
  amountCents: PREVIEW_SAMPLE.payment.amountCents,
  dueDate: PLUS_7 as PlanPayment["dueDate"],
  paid: false,
  deletedAt: null,
  itemDeleted: false,
  itemStatus: "agreed",
  kind: "deposit",
  supplierName: null,
};

/** What the job really builds for the sample sentence: the other partner's `option_added` event. */
const NEWS_TITLE = "la torta";
const NEWS_SENTENCE = `${PREVIEW_SAMPLE.partner} ha aggiunto un'opzione: ${NEWS_TITLE}`;

async function job(kind: "reminder" | "digest", saved: Fields | null): Promise<EmailMessage[]> {
  const members = [
    member("A", kind === "reminder" ? { remindersEnabled: true } : { digestEnabled: true }),
    member("B"),
  ];
  const data: WeddingJobData = {
    tasks:
      kind === "reminder"
        ? [
            task("t1", PREVIEW_SAMPLE.task, PLUS_7),
            task("t2", PREVIEW_SAMPLE.taskToday, TODAY),
          ]
        : [task("t1", PREVIEW_SAMPLE.task, PLUS_7)],
    payments: [
      kind === "digest"
        ? payment
        : {
            ...payment,
            supplierName: PREVIEW_SAMPLE.paymentDue.name,
            kind: PREVIEW_SAMPLE.paymentDue.kind,
            amountCents: PREVIEW_SAMPLE.paymentDue.amountCents,
          },
    ],
    dateDecided: true,
    dueChangedOn: new Map(),
    people: members.map((m) => ({ userId: m.userId, firstName: m.firstName, label: m.label })),
    audit: [],
    decisionEvents: [
      {
        id: 1,
        at: "2027-03-07T08:00:00Z",
        kind: "option_added",
        actorId: "user-B",
        decisionKey: "location",
        optionTitle: NEWS_TITLE,
      },
    ],
    themeId: THEME,
    texts: saved ? { [kind]: { subject: saved.subject, greeting: saved.greeting, body: saved.body } } : {},
  };
  const db: JobDb = {
    syncTimeline: async () => 1,
    recordHeartbeat: async () => undefined,
    recipients: async () => members,
    loadWeddingData: async () => data,
    doneItemKeys: async () => [],
    claim: async () => ({ status: "claimed", id: 1 }),
    markSent: async () => undefined,
    fail: async () => undefined,
    quotaStatus: async () => ({ sentToday: 0, sentMonth: 0, skippedToday: 0, skippedMonth: 0 }),
  };
  const sender = new FakeSender();
  const summary = await runDailyJob({
    clock: { now: () => NOW },
    sender,
    db,
    caps: { daily: 50, monthly: 1500 },
    emailEnabled: true,
    siteUrl: SITE,
  });
  expect(summary).toMatchObject({ ok: true, errors: 0 });
  return sender.sent;
}

/**
 * The job stores what `readStoredTexts` returned: an invalid field is already `null` there. Here the stored row is fed
 * as the reader would give it, so the broken case passes the reader's own cleaning first.
 */
async function readerOutput(kind: EmailKind, saved: Fields | null): Promise<Fields | null> {
  if (!saved) return null;
  const { readStoredTexts } = await import("@/features/email-texts/read");
  const client = {
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve({ data: row(kind, saved), error: null }).then(resolve),
      };
      return chain;
    },
  };
  const out = await readStoredTexts(client as never, "w1", [kind]);
  return out[kind] ?? null;
}

describe("parity: reminder through runDailyJob", () => {
  for (const c of cases("reminder")) {
    it(c.name, async () => {
      const stored = await readerOutput("reminder", c.saved);
      const sent = await job("reminder", stored);
      expect(sent).toHaveLength(1);
      const preview = previewOf("reminder", c.saved);
      expect(preview.invalid.map((i) => i.field)).toEqual(c.invalid);
      same(sent[0]!, preview);
      if (c.invalid.length) expect(sent[0]!.html).not.toContain("sito.example.test");
    });
  }
});

describe("parity: digest through runDailyJob", () => {
  for (const c of cases("digest")) {
    it(c.name, async () => {
      const stored = await readerOutput("digest", c.saved);
      const sent = await job("digest", stored);
      expect(sent).toHaveLength(1);
      const preview = previewOf("digest", c.saved);
      expect(preview.invalid.map((i) => i.field)).toEqual(c.invalid);
      same(sent[0]!, preview, [escapeHtml(PREVIEW_SAMPLE.news), escapeHtml(NEWS_SENTENCE)]);
      if (c.invalid.length) expect(sent[0]!.html).not.toContain("sito.example.test");
    });
  }
});

// --------------------------------------------------------------------------------- recovery

function recoveryDeps(saved: Fields | null, sender: FakeSender) {
  const from = (table: string) => {
    if (table === "wedding_partners") {
      return {
        select: () => ({
          eq: () => ({
            limit: async () => ({
              data: [{ wedding_id: "w1", first_name: PREVIEW_SAMPLE.recipient, label: null }],
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "weddings") {
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: { theme_id: THEME }, error: null }) }),
        }),
      };
    }
    return { select: () => ({ eq: () => ({ in: async () => ({ data: row("recovery", saved), error: null }) }) }) };
  };
  const client = {
    rpc: async () => ({ data: { allowed: true }, error: null }),
    from,
    auth: {
      admin: {
        generateLink: async () => ({
          data: {
            properties: { hashed_token: "parity-token-hash" },
            user: { id: "user-1", email: "anna@example.test" },
          },
          error: null,
        }),
      },
    },
  };
  return { client: client as never, secret: "parity-secret", sender, siteUrl: SITE, timeoutMs: 5000 };
}

describe("parity: recovery through sendRecovery", () => {
  for (const c of cases("recovery")) {
    it(c.name, async () => {
      const sender = new FakeSender();
      await sendRecovery({ email: "anna@example.test", ip: "203.0.113.77" }, recoveryDeps(c.saved, sender));
      expect(sender.sent).toHaveLength(1);
      const preview = previewOf("recovery", c.saved);
      expect(preview.invalid.map((i) => i.field)).toEqual(c.invalid);
      same(sender.sent[0]!, preview);
      if (c.invalid.length) expect(sender.sent[0]!.html).not.toContain("sito.example.test");
    });
  }
});

describe("the parity check can fail (it is not a tautology)", () => {
  it("a different text gives a different email: custom texts are not the defaults", () => {
    const custom = previewOf("invite", CUSTOM.invite);
    const plain = previewOf("invite", null);
    expect(custom.html).not.toBe(plain.html);
    expect(custom.subject).not.toBe(plain.subject);
  });
});
