import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredTexts } from "@/domain/email-texts";
import {
  renderDigestEmail,
  renderInviteEmail,
  renderRecoveryEmail,
  renderReminderEmail,
  type DigestEmailInput,
  type InviteEmailInput,
  type ReminderEmailInput,
} from "./index";

const SITE = "https://app.example.test";
const URL_ = `${SITE}/auth/conferma?token_hash=fake-hash&type=recovery`;
const UNSUB = `${SITE}/email/disattiva?tipo=reminders&t=abc.def`;
const INVITE_URL = `${SITE}/invito/Tok-en_0123456789`;
const NULLS: StoredTexts = { subject: null, greeting: null, body: null };
const GOLDEN = join(
  __dirname,
  "..",
  "..",
  "..",
  "..",
  "tests",
  "unit",
  "email-golden",
  "files",
  "templates",
);

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE));
afterEach(() => vi.unstubAllEnvs());

const invite = (extra: Partial<InviteEmailInput> = {}) =>
  renderInviteEmail({
    inviteeName: "Luca",
    inviterName: "Anna",
    url: INVITE_URL,
    expiresAt: new Date("2027-03-18T23:30:00Z"),
    ...extra,
  });
const reminder = (extra: Partial<ReminderEmailInput> = {}) =>
  renderReminderEmail({
    recipientName: "Anna",
    sevenDays: [],
    today: [{ title: "Scegliere le fedi", dueDate: "2027-03-11" }],
    appUrl: `${SITE}/percorso`,
    unsubscribeUrl: UNSUB,
    ...extra,
  });
const digest = (extra: Partial<DigestEmailInput> = {}) =>
  renderDigestEmail({
    recipientName: "Anna",
    partnerName: "Luca",
    todo: [{ title: "Prenotare la sala", dueDate: "2027-03-18" }],
    payments: [{ description: "Acconto", amountCents: 12345, dueDate: "2027-03-20" }],
    news: ["Nuova idea"],
    appUrl: `${SITE}/`,
    preferencesUrl: `${SITE}/altro/promemoria`,
    unsubscribeUrl: UNSUB,
    ...extra,
  })!;

describe("AC14: an all-null row is the same as no row", () => {
  const cases: [string, (t?: StoredTexts | null) => unknown][] = [
    ["invite named", (texts) => invite({ ...(texts === undefined ? {} : { texts }) })],
    [
      "invite no name",
      (texts) => invite({ inviteeName: null, ...(texts === undefined ? {} : { texts }) }),
    ],
    ["reminder", (texts) => reminder({ ...(texts === undefined ? {} : { texts }) })],
    ["digest", (texts) => digest({ ...(texts === undefined ? {} : { texts }) })],
    [
      "recovery",
      (texts) =>
        renderRecoveryEmail({
          recipientName: "Anna",
          url: URL_,
          ...(texts === undefined ? {} : { texts }),
        }),
    ],
  ];
  it.each(cases)("%s", (_name, render) => {
    expect(render(NULLS)).toEqual(render());
    expect(render(null)).toEqual(render());
  });

  it("matches the committed golden files (read only) with all-null texts", () => {
    const read = (name: string) => readFileSync(join(GOLDEN, `${name}.json`), "utf8");
    const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";
    expect(json(invite({ texts: NULLS }))).toBe(read("invite-named"));
    expect(json(invite({ inviteeName: null, texts: NULLS }))).toBe(read("invite-name-null"));
    expect(json(invite({ inviteeName: "", texts: NULLS }))).toBe(read("invite-name-empty"));
    expect(
      json(
        reminder({
          recipientName: "a te",
          today: [{ title: "Compito 1", dueDate: "2027-03-11" }],
          texts: NULLS,
        }),
      ),
    ).toBe(read("reminder-name-fallback"));
  });
});

describe("stored texts are used", () => {
  const texts: StoredTexts = {
    subject: "Oggetto per {nome}",
    greeting: "Ehi {nome}!",
    body: "Riga uno\nRiga due",
  };

  it("invite: subject, greeting and body; fixed parts stay", () => {
    const m = invite({ texts: { ...texts, subject: "{partner} scrive a {nome}" } });
    expect(m.subject).toBe("Anna scrive a Luca");
    expect(m.html).toContain("Ehi Luca!");
    expect(m.html).toContain("Riga uno<br>Riga due");
    expect(m.text).toContain("Ehi Luca!\n\nRiga uno\nRiga due\n\n");
    expect(m.html).toContain("Entra nello spazio");
    expect(m.html).toContain("Il link vale 7 giorni");
    expect(m.text).toContain(`Entra nello spazio: ${INVITE_URL}`);
  });

  it("reminder: greeting and body change, the subject is always the app's", () => {
    const m = reminder({ texts });
    expect(m.subject).toBe("Oggi: Scegliere le fedi");
    expect(m.html).toContain("Ehi Anna!");
    expect(m.html).toContain("Riga uno<br>Riga due");
    expect(m.html).toContain("disattiva i promemoria");
    expect(m.headers?.["List-Unsubscribe"]).toBe(`<${UNSUB}>`);
  });

  it("digest: subject uses both placeholders", () => {
    const m = digest({ texts: { ...texts, subject: "{nome} e {partner}" } });
    expect(m.subject).toBe("Anna e Luca");
    expect(m.html).toContain("Ehi Anna!");
    expect(m.text).toContain("Riga uno\nRiga due");
    expect(m.html).toContain("Novità di Luca");
  });

  it("recovery: two paragraphs, fixed sentence, button, footer, logo", () => {
    const m = renderRecoveryEmail({ recipientName: "Anna", url: URL_, texts });
    expect(m.subject).toBe("Oggetto per Anna");
    expect(m.html).toMatch(
      /<p style="margin:0 0 16px">Ehi Anna!<\/p>\n<p style="margin:0 0 16px">Riga uno<br>Riga due<\/p>/,
    );
    expect(m.html).toContain("Il link vale un&#39;ora. Se non l&#39;hai chiesto tu");
    expect(m.html).toContain(">Entra</a>");
    expect(m.html).toContain("Questa email di accesso non si può disattivare.");
    expect(m.html).toContain("<img src=");
    expect(m.text).toContain(`Entra: ${URL_}`);
    expect(m.headers).toBeUndefined();
  });

  it("recovery defaults: greeting and text are separate paragraphs", () => {
    const m = renderRecoveryEmail({ recipientName: null, url: URL_ });
    expect(m.subject).toBe("Il tuo accesso a roadmap2yes");
    expect(
      m.text.startsWith(
        "Ciao,\n\nEcco il tuo accesso. Apri il link per scegliere un nuovo codice d'accesso.\n\n",
      ),
    ).toBe(true);
  });
});

describe("AC11: an invalid stored field falls back by itself, per email", () => {
  const bad = (field: "subject" | "greeting" | "body", value: string): StoredTexts => ({
    ...NULLS,
    [field]: value,
  });
  const SENTINEL = "SENTINEL-" + "x".repeat(2000);
  const reasons = [`${SENTINEL}`, "link http://evil.test/x", "ciao {link}", "ciao\u0007bell"];

  it.each(reasons)("invite, only the bad field returns to default (%s)", (value) => {
    const m = invite({
      texts: { subject: "Ok per {nome}", greeting: value, body: "Corpo valido" },
    });
    expect(m.subject).toBe("Ok per Luca");
    expect(m.html).toContain("Ciao Luca,");
    expect(m.html).toContain("Corpo valido");
    expect(m.html).not.toContain("SENTINEL");
    expect(m.html).not.toContain("evil.test");
  });
  it.each(reasons)("reminder (%s)", (value) => {
    expect(reminder({ texts: bad("body", value) })).toEqual(reminder());
  });
  it.each(reasons)("digest (%s)", (value) => {
    expect(digest({ texts: bad("subject", value) })).toEqual(digest());
    expect(digest({ texts: bad("greeting", value) })).toEqual(digest());
  });
  it.each(reasons)("recovery (%s)", (value) => {
    const base = renderRecoveryEmail({ recipientName: "Anna", url: URL_ });
    for (const field of ["subject", "greeting", "body"] as const) {
      expect(
        renderRecoveryEmail({ recipientName: "Anna", url: URL_, texts: bad(field, value) }),
      ).toEqual(base);
    }
  });
  it("a placeholder not allowed for that email falls back ({partner} in reminder and recovery)", () => {
    expect(reminder({ texts: bad("greeting", "Ciao {partner}") })).toEqual(reminder());
    const base = renderRecoveryEmail({ recipientName: "Anna", url: URL_ });
    expect(
      renderRecoveryEmail({ recipientName: "Anna", url: URL_, texts: bad("body", "{partner}") }),
    ).toEqual(base);
  });
  it("subject that is empty after filling goes back to the default", () => {
    expect(invite({ inviteeName: null, texts: { ...NULLS, subject: "{nome}" } }).subject).toBe(
      "Anna ti ha invitato su roadmap2yes",
    );
    expect(
      renderRecoveryEmail({
        recipientName: null,
        url: URL_,
        texts: { ...NULLS, subject: "{nome}" },
      }).subject,
    ).toBe("Il tuo accesso a roadmap2yes");
  });
});

describe("B1/B2: names", () => {
  it("missing names keep today's fallbacks", () => {
    expect(invite({ inviteeName: null }).html).toContain("Ciao,");
    expect(renderRecoveryEmail({ recipientName: null, url: URL_ }).text).toMatch(/^Ciao,\n/);
    expect(renderRecoveryEmail({ recipientName: "", url: URL_ }).text).toMatch(/^Ciao,\n/);
  });
  it("a name that contains a placeholder is not read again", () => {
    const m = invite({
      inviteeName: "{partner}",
      texts: { ...NULLS, greeting: "Ciao {nome}, da {partner}" },
    });
    expect(m.text).toContain("Ciao {partner}, da Anna");
  });
});

describe("AC7: nothing the couple or a name writes becomes code, a header or a link", () => {
  const EVIL = `<img src=x onerror=alert(1)><script>alert(1)</script> "&'`;
  const hostile: StoredTexts = {
    subject: null,
    greeting: "Ciao <b>{nome}</b>",
    body: "<a href=x>clic</a>\n<script>",
  };

  it.each([
    ["invite", () => invite({ inviteeName: EVIL, texts: hostile })],
    ["reminder", () => reminder({ recipientName: EVIL, texts: hostile })],
    ["digest", () => digest({ recipientName: EVIL, texts: hostile })],
    ["recovery", () => renderRecoveryEmail({ recipientName: EVIL, url: URL_, texts: hostile })],
  ])("%s: escaped, only the layout's own tags", (_n, render) => {
    const m = render();
    expect(m.html).not.toMatch(/<script/i);
    expect(m.html).not.toContain("<b>");
    expect(m.html).not.toContain("<a href=x>");
    expect(m.html.match(/<img/gi)).toHaveLength(2); // roses and logo
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.html).toContain("&lt;a href=x&gt;clic&lt;/a&gt;<br>&lt;script&gt;");
  });

  it("line breaks in names never reach the subject or the headers", () => {
    const NAME = "Mario\r\nBcc: spy@example.test";
    for (const m of [
      invite({
        inviteeName: NAME,
        inviterName: NAME,
        texts: { ...NULLS, subject: "{partner} - {nome}" },
      }),
      digest({ partnerName: NAME, texts: { ...NULLS, subject: "{partner} / {nome}" } }),
      renderRecoveryEmail({
        recipientName: NAME,
        url: URL_,
        texts: { ...NULLS, subject: "per {nome}" },
      }),
    ]) {
      expect(m.subject).not.toMatch(/[\r\n]/);
      expect(m.subject).toContain("Mario Bcc: spy@example.test");
      expect(JSON.stringify(m.headers ?? {})).not.toMatch(/spy@/);
    }
  });

  it("new lines of the text show in HTML and in plain text", () => {
    const m = invite({ texts: { ...NULLS, body: "A\nB\nC" } });
    expect(m.html).toContain("A<br>B<br>C");
    expect(m.text).toContain("A\nB\nC");
  });

  it("recovery: the only links are the button, none from the texts", () => {
    const m = renderRecoveryEmail({ recipientName: "Anna", url: URL_, texts: hostile });
    expect(m.html.match(/<a /g)).toHaveLength(1);
    expect(m.headers).toBeUndefined();
  });
});
