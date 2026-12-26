import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPROVED_THEME_IDS, getTheme } from "@/themes/approved";
import { contrastRatio, TEXT_MIN } from "@/themes/contrast";
import type { Hex } from "@/themes/types";
import {
  renderDigestEmail,
  renderEmailChangedNotice,
  renderInviteEmail,
  renderReminderEmail,
  renderTempCodeNotice,
} from "./index";
import { underText } from "./glass";
import { mailLights } from "./layout";

const EVIL = `<img src=x onerror=alert(1)>"&`;
const ESCAPED = "&lt;img src=x onerror=alert(1)&gt;&quot;&amp;";
const URL = "https://app.example.test/invito/abc";
const UNSUB = "https://app.example.test/email/disattiva?tipo=reminders&t=abc.def";
const SITE = "https://site.example.test";

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE));
afterEach(() => vi.unstubAllEnvs());

const LOGO_IMG = /<img src="([^"]*)" width="140" height="33" alt="roadmap2yes" style="[^"]*">/g;

const ROSES_IMG = /<img src="([^"]*)" width="540" alt="" style="[^"]*">/g;

/** QA-7: the only `<img` allowed are the roses and the logo, with a fixed shape and no user-controlled data. */
function expectOnlyBrandImgs(html: string): void {
  expect(html.match(/<img/gi)).toHaveLength(2);
  const roses = [...html.matchAll(ROSES_IMG)];
  expect(roses).toHaveLength(1);
  expect(roses[0]![1]).toMatch(new RegExp(`^${SITE}/brand/email/header-[a-z0-9-]+\\.jpg$`));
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
    expectOnlyBrandImgs(html);
    expect(html).toContain(`src="${SITE}/brand/email/logo-${id}.png"`);
    expect(html).toContain(`src="${SITE}/brand/email/header-${id}.jpg"`);
    expect(html).toContain('width="140" height="33" alt="roadmap2yes"');
    expect(html).toContain("font:700 15px/33px");
    expect(html).toContain("roadmap2yes</p>"); // text name stays readable in the footer
    for (const kind of [`header-${id}.jpg`, `logo-${id}.png`])
      expect(existsSync(join(process.cwd(), "public/brand/email", kind)), kind).toBe(true);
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
    expectOnlyBrandImgs(html);
    expect(html).toContain(`src="${SITE}/brand/email/logo-${shown}.png"`);
    expect(html).toContain(`color:${getTheme(shown).light.primary}`);
  });

  it("takes the logo host from the configured site URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://other.example.test/");
    expect(render("giardino")).toContain('src="https://other.example.test/brand/email/logo-giardino.png"');
  });

  it("every text of the frame is >= 4.5:1 in every theme", () => {
    for (const id of APPROVED_THEME_IDS) {
      const p = getTheme(id).light;
      for (const [text, ground] of [
        // on the glass, over each of the lights of the page
        ...underText(p.card, mailLights(id, p.background)).flatMap((ground) => [
          [p.primary, ground],
          [p.foreground, ground],
          [p.mutedForeground, ground],
        ]),
        [p.primaryForeground, p.primary],
        [p.paper, p.foreground], // footer
      ] as [Hex, Hex][]) {
        expect(contrastRatio(text, ground), `${id} ${text} on ${ground}`).toBeGreaterThanOrEqual(TEXT_MIN);
      }
    }
  });

  it("takes the colours of the shown theme; Giardino without one", () => {
    for (const id of [...APPROVED_THEME_IDS, "toscana"]) {
      const p = getTheme(id).light;
      const html = render(id);
      expect(html).toContain(`bgcolor="${p.primary}"`);
      expect(html).toContain(`bgcolor="${p.foreground}"`);
      expect(html).toContain(`background-color:${p.background}`);
      expect(html).toContain(`background-color:${p.card};background-color:rgba(`); // flat colour first
    }
    expect(render()).toBe(render("giardino"));
    expect(render("nope")).toBe(render("giardino"));
  });

  it("links of the footer are light on the dark band", () => {
    const common = { recipientName: "T", appUrl: URL, unsubscribeUrl: UNSUB, themeId: "velluto" };
    const task = { title: "x", dueDate: "2026-12-01" };
    const reminder = renderReminderEmail({ ...common, sevenDays: [task], today: [] }).html;
    const digest = renderDigestEmail({
      ...common,
      partnerName: "P",
      todo: [task],
      payments: [],
      news: [],
      preferencesUrl: URL,
    })!.html;
    const { foreground, paper } = getTheme("velluto").light;
    for (const [html, count] of [
      [reminder, 1],
      [digest, 2],
    ] as const) {
      const links = html.slice(html.lastIndexOf(`bgcolor="${foreground}"`)).match(/<a [^>]*>/g) ?? [];
      expect(links).toHaveLength(count);
      for (const link of links) expect(link).toContain(`style="color:${paper};text-decoration:underline"`);
    }
  });

  it("gives Outlook, which ignores max-width, a table of 560 px", () => {
    const html = render("velluto");
    expect(html).toMatch(/<!--\[if mso\]><table [^>]*align="center" width="560"[^>]*><tr><td><!\[endif\]-->/);
    expect(html).toContain("<!--[if mso]></td></tr></table><![endif]-->");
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
    expectOnlyBrandImgs(mail.html);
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
    expectOnlyBrandImgs(m.html);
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
    expectOnlyBrandImgs(m.html);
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
    expectOnlyBrandImgs(m!.html);
    expect(m!.text).toContain("Opzioni > Promemoria");
    expect(m!.headers?.["List-Unsubscribe"]).toBe(`<${UNSUB}>`);
  });
});
