import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPROVED_THEME_IDS, getTheme } from "@/themes/approved";
import { contrastRatio, UI_MIN } from "@/themes/contrast";
import { DEFAULT_PALETTE } from "./layout";
import {
  renderDigestEmail,
  renderEmailChangedNotice,
  renderInviteEmail,
  renderReminderEmail,
  renderTempCodeNotice,
} from "./index";

const EVIL = `<img src=x onerror=alert(1)>"&`;
const ESCAPED = "&lt;img src=x onerror=alert(1)&gt;&quot;&amp;";
const URL = "https://app.example.test/invito/abc";
const UNSUB = "https://app.example.test/email/disattiva?tipo=reminders&t=abc.def";
const SITE = "https://site.example.test";

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE));
afterEach(() => vi.unstubAllEnvs());

const LOGO_IMG = /<img src="([^"]*)" width="140" height="33" alt="roadmap2yes" style="[^"]*">/g;

/** QA-7: the only `<img` allowed is the logo, with a fixed shape and no user-controlled data. */
function expectOnlyLogoImg(html: string): void {
  expect(html.match(/<img/gi)).toHaveLength(1);
  const logos = [...html.matchAll(LOGO_IMG)];
  expect(logos).toHaveLength(1);
  expect(logos[0]![1]).toMatch(new RegExp(`^${SITE}/brand/email/logo-[a-z0-9-]+\\.png$`));
}

describe("logo", () => {
  const render = (themeId?: string) =>
    renderInviteEmail({
      inviteeName: null,
      inviterName: "Tito",
      url: URL,
      expiresAt: new Date("2026-11-30T10:00:00Z"),
      ...(themeId === undefined ? {} : { themeId }),
    }).html;

  it.each(APPROVED_THEME_IDS)("uses the %s logo with size and alt text", (id) => {
    const html = render(id);
    expectOnlyLogoImg(html);
    expect(html).toContain(`src="${SITE}/brand/email/logo-${id}.png"`);
    expect(html).toContain('width="140" height="33" alt="roadmap2yes"');
    expect(html).toContain("font:700 15px/33px");
    expect(html).toContain("roadmap2yes</td>"); // text name stays readable in the footer
  });

  it("falls back to Giardino when the theme is missing or not approved", () => {
    const expected = `src="${SITE}/brand/email/logo-giardino.png"`;
    for (const bad of [undefined, "", "nope", '"><script>', "../../x", "GIARDINO"]) {
      const html = render(bad);
      expect(html).toContain(expected);
      expect(html).not.toContain("<script>");
    }
  });

  it.each([
    ["essenziale", "giardino"],
    ["art-deco", "giardino"],
    ["rosa-antico", "velluto"],
    ["toscana", "velluto"],
    ["boho", "velluto"],
    ["sera", "velluto"],
    ["vivace", "velluto"],
    ["amalfi", "mediterraneo"],
  ])("uses the logo of the shown theme for the removed %s", (saved, shown) => {
    const html = render(saved);
    expectOnlyLogoImg(html);
    expect(html).toContain(`src="${SITE}/brand/email/logo-${shown}.png"`);
    expect(html).toContain(`color:${getTheme(shown).light.primary}`);
  });

  it("takes the logo host from the configured site URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://other.example.test/");
    expect(render("giardino")).toContain('src="https://other.example.test/brand/email/logo-giardino.png"');
  });

  it("alt text of every approved theme is >= 3:1 on the Giardino email card", () => {
    for (const id of APPROVED_THEME_IDS) {
      expect(contrastRatio(getTheme(id).light.primary, DEFAULT_PALETTE.card)).toBeGreaterThanOrEqual(UI_MIN);
    }
  });

  it("keeps the Giardino palette whatever the theme", () => {
    const strip = (h: string) => h.replace(LOGO_IMG, "");
    expect(strip(render("giardino"))).toBe(strip(render(APPROVED_THEME_IDS.at(-1))));
  });

  it("forwards themeId from the other templates", () => {
    const id = APPROVED_THEME_IDS.find((t) => t !== "giardino")!;
    const url = `src="${SITE}/brand/email/logo-${id}.png"`;
    const notice = renderTempCodeNotice({
      recipientName: "T",
      actorName: "J",
      loginUrl: URL,
      themeId: id,
    });
    const reminder = renderReminderEmail({
      recipientName: "T",
      sevenDays: [{ title: "x", dueDate: "2026-12-01" }],
      today: [],
      appUrl: URL,
      unsubscribeUrl: UNSUB,
      themeId: id,
    });
    const digest = renderDigestEmail({
      recipientName: "T",
      partnerName: "J",
      todo: [{ title: "x", dueDate: "2026-12-01" }],
      payments: [],
      news: [],
      appUrl: URL,
      preferencesUrl: URL,
      unsubscribeUrl: UNSUB,
      themeId: id,
    });
    for (const html of [notice.html, reminder.html, digest!.html]) expect(html).toContain(url);
  });
});

describe("invite", () => {
  let mail: ReturnType<typeof renderInviteEmail>;
  beforeEach(() => {
    mail = renderInviteEmail({
      inviteeName: EVIL,
      inviterName: EVIL,
      url: URL,
      expiresAt: new Date("2026-11-30T10:00:00Z"),
    });
  });
  it("escapes user text, keeps a text alternative and the link", () => {
    expectOnlyLogoImg(mail.html);
    expect(mail.html).toContain(ESCAPED);
    expect(mail.html).toContain('lang="it"');
    expect(mail.html).toContain(URL);
    expect(mail.text).toContain(URL);
    expect(mail.text).toContain("fino al 30 novembre");
    expect(mail.text).toContain("Ciao");
  });
  it("is not unsubscribable", () => {
    expect(mail.headers).toBeUndefined();
    expect(mail.html).not.toContain("disattiva?");
    expect(mail.text).toContain("non si può disattivare");
  });
  it("subject has no line breaks", () => {
    const m = renderInviteEmail({
      inviteeName: null,
      inviterName: "Tito\r\nBcc: x",
      url: URL,
      expiresAt: new Date(),
    });
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
});

describe("security notices", () => {
  it("temp code notice escapes and has no unsubscribe", () => {
    const m = renderTempCodeNotice({ recipientName: "Tito", actorName: EVIL, loginUrl: URL });
    expect(m.html).toContain(ESCAPED);
    expectOnlyLogoImg(m.html);
    expect(m.headers).toBeUndefined();
    expect(m.text).toContain(URL);
  });
  it("email changed notice", () => {
    const m = renderEmailChangedNotice({ recipientName: EVIL, loginUrl: URL });
    expect(m.html).toContain(ESCAPED);
    expect(m.subject).toBe("La tua email di accesso è cambiata");
  });
});

describe("reminder", () => {
  const task = (title: string, dueDate = "2026-11-30") => ({ title, dueDate });
  it("single task, 7 days", () => {
    const m = renderReminderEmail({
      recipientName: "Tito",
      sevenDays: [task("Prenotare la location")],
      today: [],
      appUrl: URL,
      unsubscribeUrl: UNSUB,
    });
    expect(m.subject).toBe("Tra 7 giorni: Prenotare la location");
    expect(m.text).toContain("lunedì 30 novembre");
  });
  it("single task, today", () => {
    const m = renderReminderEmail({
      recipientName: "Tito",
      sevenDays: [],
      today: [task("Prenotare la location")],
      appUrl: URL,
      unsubscribeUrl: UNSUB,
    });
    expect(m.subject).toBe("Oggi: Prenotare la location");
  });
  it("groups, limits to 5 rows per block, escapes, adds unsubscribe link and headers", () => {
    const many = Array.from({ length: 7 }, (_, i) => task(`${EVIL} ${i}`));
    const m = renderReminderEmail({
      recipientName: "Tito",
      sevenDays: many,
      today: [{ title: "Location", dueDate: "2026-11-23", provisional: true }],
      appUrl: URL,
      unsubscribeUrl: UNSUB,
    });
    expect(m.subject).toBe("Promemoria di oggi: 8 cose da fare");
    expectOnlyLogoImg(m.html);
    expect(m.html).toContain("e altri 2");
    expect(m.text).toContain("e altri 2");
    expect(m.text).toContain("(data provvisoria)");
    expect(m.html).toContain("disattiva i promemoria");
    expect(m.text).toContain(UNSUB);
    expect(m.headers).toEqual({
      "List-Unsubscribe": `<${UNSUB}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });
  it("does not trust unsubscribe URLs: javascript: links and bad headers are neutralised", () => {
    const m = renderReminderEmail({
      recipientName: "T",
      sevenDays: [task("x")],
      today: [],
      appUrl: URL,
      unsubscribeUrl: "javascript:alert(1)",
    });
    expect(m.html).not.toContain("javascript:");
    expect(m.headers).toBeUndefined();
    const d = renderDigestEmail({
      recipientName: "T",
      partnerName: "J",
      todo: [task("x")],
      payments: [],
      news: [],
      appUrl: URL,
      preferencesUrl: "javascript:alert(2)",
      unsubscribeUrl: "https://a.example.test/u>\r\nBcc: x",
    });
    expect(d!.html).not.toContain("javascript:");
    expect(d!.headers).toBeUndefined();
  });
  it("refuses an empty reminder", () => {
    expect(() =>
      renderReminderEmail({
        recipientName: "T",
        sevenDays: [],
        today: [],
        appUrl: URL,
        unsubscribeUrl: UNSUB,
      }),
    ).toThrow();
  });
});

describe("digest", () => {
  const base = {
    recipientName: "Tito",
    partnerName: "Jolanda",
    appUrl: URL,
    preferencesUrl: "https://app.example.test/altro/promemoria",
    unsubscribeUrl: UNSUB,
  };
  it("returns null when there is nothing to report", () => {
    expect(renderDigestEmail({ ...base, todo: [], payments: [], news: [] })).toBeNull();
  });
  it("renders sections, overdue as 'da recuperare', max 3 news, euro amounts", () => {
    const m = renderDigestEmail({
      ...base,
      todo: [
        { title: "Location", dueDate: "2026-11-20", overdue: true },
        { title: EVIL, dueDate: "2026-11-30" },
      ],
      payments: [{ description: "Acconto", amountCents: 150000, dueDate: "2026-12-01" }],
      news: ["a", "b", "c", "d"],
    });
    expect(m).not.toBeNull();
    expect(m!.text).toContain("Location, da recuperare");
    expect(m!.text).toContain("Acconto, € 1.500, martedì 1 dicembre");
    expect(m!.text).toContain("Novità di Jolanda");
    expect(m!.text).toContain("e altri 1");
    expect(m!.html).toContain(ESCAPED);
    expectOnlyLogoImg(m!.html);
    expect(m!.text).toContain("Opzioni > Promemoria");
    expect(m!.headers?.["List-Unsubscribe"]).toBe(`<${UNSUB}>`);
  });
});
