import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  renderDigestEmail,
  renderEmailChangedNotice,
  renderInviteEmail,
  renderReminderEmail,
  renderTempCodeNotice,
  type DigestEmailInput,
  type ReminderEmailInput,
  type ReminderPayment,
  type ReminderPayments,
} from "@/lib/email/templates";
import { getTheme } from "@/themes/approved";

/**
 * AC14 (FEAT-2026-020): the 5 emails the app composes today, captured BEFORE any refactor. Each case
 * compares the renderer output with a committed file (`fs` + `toBe`: no snapshot API, no `-u`, no
 * writer in this file). A change that is meant to alter an email must say so in review.
 * FEAT-2026-029 regenerated them once: the difference is colours only (new Giardino palette and the
 * logo of the shown theme). FEAT-2026-039 regenerated the HTML once: roses, logo, colours and footer of the
 * theme; subjects, plain texts and headers are the same.
 * Regenerated once more for the glass look (same feature): styles only, not one word.
 */
const SITE = "https://app.example.test";
const DIR = join(__dirname, "files", "templates");

function golden(name: string, rendered: unknown): void {
  const expected = readFileSync(join(DIR, `${name}.json`), "utf8");
  expect(JSON.stringify(rendered, null, 2) + "\n").toBe(expected);
}

// A removed theme as still saved, translated to one that is not the default (Velluto), so a
// renderer that ignored theme or palette would be caught (FEAT-2026-029 AC1).
const THEMED = { themeId: "toscana", palette: getTheme("toscana").light };

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const EXPIRES = new Date("2027-03-18T23:30:00Z"); // 19 March in Rome: the zone must not matter
const INVITE_URL = `${SITE}/invito/Tok-en_0123456789`;
const LOGIN_URL = `${SITE}/accesso`;
const UNSUB = `${SITE}/email/disattiva?tipo=reminders&t=abc.def`;
const NASTY = `Anna <b>"Ciao"</b> & 'Co'\nLuca`;

it("the themed cases differ from the default", () => {
  expect(THEMED.palette).not.toEqual(getTheme("giardino").light);
});

describe("golden: invite", () => {
  const base = { inviterName: "Anna", url: INVITE_URL, expiresAt: EXPIRES };
  it("name present", () => {
    golden("invite-named", renderInviteEmail({ ...base, inviteeName: "Luca" }));
  });
  it("name missing (null)", () => {
    golden("invite-name-null", renderInviteEmail({ ...base, inviteeName: null }));
  });
  it("name missing (empty string)", () => {
    golden("invite-name-empty", renderInviteEmail({ ...base, inviteeName: "" }));
  });
  it("special characters", () => {
    golden(
      "invite-special",
      renderInviteEmail({
        inviterName: NASTY,
        inviteeName: NASTY,
        url: `${SITE}/invito/a&b"c`,
        expiresAt: EXPIRES,
      }),
    );
  });
  it("different theme", () => {
    golden("invite-theme", renderInviteEmail({ ...base, inviteeName: "Luca", ...THEMED }));
  });
});

const task = (title: string, day: string, provisional = false) => ({
  title,
  dueDate: day as `${number}-${number}-${number}`,
  provisional,
});
const many = (n: number, day: string) =>
  Array.from({ length: n }, (_, i) => task(`Compito ${i + 1}`, day));

describe("golden: reminder", () => {
  const base = { recipientName: "Anna", appUrl: `${SITE}/percorso`, unsubscribeUrl: UNSUB };
  const reminder = (extra: Partial<ReminderEmailInput>) =>
    renderReminderEmail({ sevenDays: [], today: [], ...base, ...extra });

  it("one task today", () => {
    golden("reminder-today-one", reminder({ today: [task("Scegliere le fedi", "2027-03-11")] }));
  });
  it("one task in 7 days, provisional date", () => {
    golden(
      "reminder-7d-one-provisional",
      reminder({ sevenDays: [task("Prenotare la sala", "2027-03-18", true)] }),
    );
  });
  it("several in 7 days only", () => {
    golden("reminder-7d-many", reminder({ sevenDays: many(2, "2027-03-15") }));
  });
  it("several today only", () => {
    golden("reminder-today-many", reminder({ today: many(3, "2027-03-11") }));
  });
  it("both blocks", () => {
    golden(
      "reminder-both",
      reminder({
        sevenDays: [task("Invitare gli ospiti", "2027-03-16")],
        today: [task("Pagare l'acconto", "2027-03-11", true)],
      }),
    );
  });
  it("more than 5 rows per block", () => {
    golden(
      "reminder-more-than-5",
      reminder({ sevenDays: many(8, "2027-03-17"), today: many(6, "2027-03-11") }),
    );
  });
  it("name fallback as the job passes it", () => {
    golden(
      "reminder-name-fallback",
      reminder({ recipientName: "a te", today: many(1, "2027-03-11") }),
    );
  });
  it("special characters", () => {
    golden(
      "reminder-special",
      reminder({
        recipientName: NASTY,
        today: [task(`${NASTY} <script>`, "2027-03-11")],
        unsubscribeUrl: `${SITE}/email/disattiva?tipo=reminders&t=a"b`,
      }),
    );
  });
  it("unsafe unsubscribe URL: no headers, link neutralised", () => {
    golden(
      "reminder-unsafe-unsubscribe",
      reminder({ today: many(1, "2027-03-11"), unsubscribeUrl: "javascript:alert(1)" }),
    );
  });
  const payments = (sevenDays: ReminderPayment[], today: ReminderPayment[]): ReminderPayments => ({
    sevenDays,
    today,
    url: `${SITE}/budget/pagamenti`,
    homeUrl: SITE,
  });
  const owed = (
    name: string,
    kind: ReminderPayment["kind"],
    amountCents: number,
    day: string,
  ): ReminderPayment => ({
    name,
    kind,
    amountCents,
    dueDate: day as `${number}-${number}-${number}`,
  });

  it("payments only", () => {
    golden(
      "reminder-payments-only",
      reminder({
        payments: payments(
          [owed("Tenuta di Castelvecchio", "balance", 450000, "2027-03-18")],
          [owed("Fiori Prova", "deposit", 30000, "2027-03-11")],
        ),
      }),
    );
  });
  it("tasks and payments", () => {
    golden(
      "reminder-mixed",
      reminder({
        today: [task("Scegliere le fedi", "2027-03-11")],
        payments: payments([owed(`Foto <Prova> & "Co"`, "other", 12345, "2027-03-18")], []),
      }),
    );
  });
  it("one payment: the name is in the subject", () => {
    const one = (today: boolean) => {
      const row = [owed("Fiori Prova", "deposit", 30000, "2027-03-11")];
      return reminder({ payments: payments(today ? [] : row, today ? row : []) }).subject;
    };
    expect(one(true)).toBe("Oggi da pagare: Fiori Prova");
    expect(one(false)).toBe("Tra 7 giorni da pagare: Fiori Prova");
  });
  it("counts in the subject, and at most 5 payment rows with today's first", () => {
    const rows = (n: number, day: string, prefix: string) =>
      Array.from({ length: n }, (_, i) => owed(`${prefix} ${i + 1}`, "other", 100, day));
    const only = reminder({
      payments: payments(rows(4, "2027-03-18", "Dopo"), rows(3, "2027-03-11", "Ora")),
    });
    expect(only.subject).toBe("Promemoria di oggi: 7 pagamenti");
    expect(only.text).toContain("- Ora 3: pagamento di € 1, oggi, giovedì 11 marzo");
    expect(only.text).toContain("- Dopo 2:");
    expect(only.text).not.toContain("- Dopo 3:");
    expect(only.text).toContain("- e altri 2");
    const mixed = reminder({
      sevenDays: many(2, "2027-03-18"),
      payments: payments(rows(1, "2027-03-18", "Dopo"), []),
    });
    expect(mixed.subject).toBe("Tra 7 giorni: 2 cose da fare e 1 pagamento");
  });
  it("different theme", () => {
    golden("reminder-theme", reminder({ today: many(1, "2027-03-11"), ...THEMED }));
  });
});

describe("golden: digest", () => {
  const base = {
    recipientName: "Anna",
    partnerName: "Luca",
    appUrl: SITE,
    preferencesUrl: `${SITE}/altro/promemoria`,
    unsubscribeUrl: `${SITE}/email/disattiva?tipo=digest&t=abc.def`,
  };
  const digest = (extra: Partial<DigestEmailInput>) =>
    renderDigestEmail({ todo: [], payments: [], news: [], ...base, ...extra });
  const pay = (description: string, amountCents: number, day: string) => ({
    description,
    amountCents,
    dueDate: day as `${number}-${number}-${number}`,
  });

  it("every section", () => {
    golden(
      "digest-all",
      digest({
        todo: [
          { ...task("Scegliere le fedi", "2027-03-12") },
          { ...task("Fiori", "2027-03-05", true), overdue: true },
        ],
        payments: [
          pay("Acconto fotografo", 150000, "2027-03-14"),
          pay("Caparra", 99050, "2027-03-09"),
        ],
        news: ["Luca ha scelto la location", "Luca ha completato «Fiori»"],
      }),
    );
  });
  it("to do only", () => {
    golden("digest-todo-only", digest({ todo: [task("Fiori", "2027-03-12")] }));
  });
  it("payments only", () => {
    golden("digest-payments-only", digest({ payments: [pay("Acconto", 12345, "2027-03-12")] }));
  });
  it("news only, partner fallback as the job passes it", () => {
    golden(
      "digest-news-only-fallback",
      digest({
        recipientName: "a te",
        partnerName: "chi organizza con te",
        news: ["Il tuo partner ha scelto la data"],
      }),
    );
  });
  it("more than 5 rows and more than 3 news", () => {
    golden(
      "digest-more-than-5",
      digest({
        todo: many(7, "2027-03-12"),
        payments: Array.from({ length: 6 }, (_, i) =>
          pay(`Rata ${i + 1}`, 100000 + i, "2027-03-13"),
        ),
        news: ["Uno", "Due", "Tre", "Quattro", "Cinque"],
      }),
    );
  });
  it("special characters", () => {
    golden(
      "digest-special",
      digest({
        recipientName: NASTY,
        partnerName: NASTY,
        todo: [task(`${NASTY} <i>`, "2027-03-12")],
        payments: [pay(`${NASTY} & Co`, 5, "2027-03-12")],
        news: [`${NASTY} ha fatto <qualcosa>`],
        preferencesUrl: `${SITE}/altro?a=1&b="2"`,
      }),
    );
  });
  it("different theme", () => {
    golden("digest-theme", digest({ todo: [task("Fiori", "2027-03-12")], ...THEMED }));
  });
  it("nothing to report: null, nothing written", () => {
    expect(digest({})).toBeNull();
  });
});

describe("golden: security notices", () => {
  it("temporary code, named", () => {
    golden(
      "tempcode-named",
      renderTempCodeNotice({ recipientName: "Luca", actorName: "Anna", loginUrl: LOGIN_URL }),
    );
  });
  it("temporary code, special characters", () => {
    golden(
      "tempcode-special",
      renderTempCodeNotice({
        recipientName: NASTY,
        actorName: NASTY,
        loginUrl: `${SITE}/a?x=1&y="2"`,
      }),
    );
  });
  it("temporary code, different theme", () => {
    golden(
      "tempcode-theme",
      renderTempCodeNotice({
        recipientName: "Luca",
        actorName: "Anna",
        loginUrl: LOGIN_URL,
        ...THEMED,
      }),
    );
  });
  it("email changed, named", () => {
    golden(
      "emailchanged-named",
      renderEmailChangedNotice({ recipientName: "Luca", loginUrl: LOGIN_URL }),
    );
  });
  it("email changed, special characters", () => {
    golden(
      "emailchanged-special",
      renderEmailChangedNotice({ recipientName: NASTY, loginUrl: LOGIN_URL }),
    );
  });
  it("email changed, different theme", () => {
    golden(
      "emailchanged-theme",
      renderEmailChangedNotice({ recipientName: "Luca", loginUrl: LOGIN_URL, ...THEMED }),
    );
  });
});
