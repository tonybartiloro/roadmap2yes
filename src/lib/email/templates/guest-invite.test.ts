import { describe, expect, it } from "vitest";
import { MIN_TEXT_CONTRAST, STYLES, contrastRatio, sampleContent, type InviteInput, type PaletteNumber, type StyleId } from "@/domain/invites";
import { underText } from "./glass";
import {
  GUEST_INVITE_TONES,
  guestInviteMessage,
  guestInviteSubject,
  letterLights,
  renderGuestInvite,
  type GuestInviteInput,
} from "./guest-invite";

const URL_ = "https://app.example.test/rsvp/tok-finto";

function render(extra: Partial<GuestInviteInput> = {}, data: Partial<InviteInput> = {}, event: "wedding" | "party" = "wedding") {
  return renderGuestInvite({
    content: sampleContent(event, data),
    subject: "Jolanda e Tito si sposano: l'invito per Marta, Luca, Sofia, Leo e Nina",
    body: "Ciao Marta, Luca, Sofia, Leo e Nina, questo è il nostro invito.",
    deadline: "Risposte entro il 12 aprile.",
    url: URL_,
    updated: false,
    ...extra,
  });
}

/** What a reader sees with images off: tags away, alt text kept. */
function visible(html: string): string {
  return html
    .replace(/<head>.*?<\/head>/s, "")
    .replace(/<img[^>]*\balt="([^"]*)"[^>]*>/g, " $1 ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

describe("the invitation by email (design section 5)", () => {
  it.each([
    ["wedding", { style: "fioritura", palette: 2 }],
    ["party", { style: "champagne", palette: 1 }],
  ] as const)("%s: closes with a band in the colours of the invitation: couple, date, who writes", (event, look) => {
    const content = sampleContent(event, look);
    const { bg, ink, accent } = content.colors;
    const { html } = render({}, look, event);
    const band = html.slice(html.indexOf("non serve rispondere a questa email."));
    expect(band).toContain(`bgcolor="${bg}"`);
    expect(band).toMatch(new RegExp(`color:${accent};[^>]*>Jolanda e Tito</p>`));
    expect(band).toMatch(new RegExp(`color:${ink};[^>]*>${content.dateText}</p>`));
    expect(band).toMatch(new RegExp(`color:${ink};[^>]*>Ti scriviamo da parte di Jolanda e Tito\\.</p>`));
  });

  it.each(["html", "text"] as const)("%s: every datum of the invitation is written, in order", (part) => {
    const email = render();
    const text = part === "html" ? visible(email.html.replace(/<img[^>]*>/, "")) : email.text;
    let from = 0;
    for (const piece of [
      "Ciao Marta, Luca, Sofia, Leo e Nina, questo è il nostro invito.",
      "Con gioia vi invitiamo al nostro matrimonio",
      "Marta, Luca, Sofia, Leo e Nina",
      "Jolanda e Tito",
      "sabato 12 giugno 2027",
      "ore 16.30",
      "Villa dei Cipressi, Fiesole",
      "Risposte entro il 12 aprile.",
      "Apri l'invito",
      URL_,
      "Per accettare o rifiutare usa il pulsante: non serve rispondere a questa email.",
      "Ti scriviamo da parte di Jolanda e Tito.",
    ]) {
      const at = text.indexOf(piece, from);
      expect(at, piece).toBeGreaterThanOrEqual(0);
      from = at + piece.length;
    }
  });

  it("the image: 360 px, inline, with the alternative text of the design", () => {
    const img = /<img[^>]*>/.exec(render().html)![0];
    expect(img).toContain('src="cid:invito"');
    expect(img).toContain("width:100%;max-width:360px");
    expect(img).toContain(
      'alt="Invito al matrimonio di Jolanda e Tito: Marta, Luca, Sofia, Leo e Nina. 12 giugno 2027, Villa dei Cipressi, Fiesole."',
    );
  });

  it("the button and the plain link open the same address; nothing is loaded from outside", () => {
    const { html } = render();
    expect(html.match(/href="([^"]*)"/g)).toEqual([`href="${URL_}"`, `href="${URL_}"`]);
    expect(html.match(/src="/g)).toHaveLength(1);
    expect(html).not.toMatch(/url\(|@import/);
  });

  it("is a letter from the couple: no app name, no logo, no unsubscribe, no other header", () => {
    const email = render();
    expect(`${email.html}${email.text}`).not.toMatch(/roadmap2yes|logo|disattiv/i);
    expect(email).not.toHaveProperty("headers");
  });

  it("party: its own words and hour, and the link opens the party", () => {
    const { html, text } = render({}, {}, "party");
    expect(html).toContain("Invito al party di Jolanda e Tito");
    expect(text).toContain("dalle 21.30");
    expect(text).toContain(`${URL_}?invito=party`);
    expect(html).toContain(`href="${URL_}?invito=party"`);
    const twice = render({ url: `${URL_}?invito=party` }, {}, "party");
    expect(twice.text).toContain(`${URL_}?invito=party\n`);
  });

  it("without hour and deadline there is no empty line for them; without a place it says so", () => {
    const { html, text } = render({ deadline: null }, { time: null, place: null });
    expect(text).not.toMatch(/ore |Risposte entro|null|undefined/);
    expect(html).not.toMatch(/ore \d|Risposte entro|null|undefined/);
    expect(text).toContain("Luogo da confermare");
  });

  it("a link that opens nothing is refused, with a fixed text", () => {
    for (const url of ["", "javascript:alert(1)", "/rsvp/x"]) {
      expect(() => render({ url })).toThrow(/^guest_invite_bad_url$/);
    }
  });
});

describe("what people type cannot break the message", () => {
  const NASTY = `Zoë <b onclick="x">"D'Amico"</b> & 'Co'`;
  const people = [{ firstName: NASTY, category: "adult" as const }];

  it("names, couple, place, phrase and text are escaped everywhere", () => {
    const { html } = render(
      { body: `${NASTY}\nseconda riga <script>x</script>`, subject: NASTY },
      { people, partner1: NASTY, place: NASTY, texts: { phrase: NASTY } },
    );
    expect(html).not.toMatch(/<b |<script|onclick="/);
    expect(html).toContain("Zoë &lt;b onclick=&quot;x&quot;&gt;&quot;D&#39;Amico&quot;&lt;/b&gt; &amp; &#39;Co&#39;");
    expect(html).toContain("<br>seconda riga &lt;script&gt;");
  });

  it("no new line, control or direction mark reaches the subject", () => {
    const { subject } = render({ subject: "Invito\r\nBcc: x@example.test\u2028\u0000\u202Eper Anna" });
    expect(subject).toBe("Invito Bcc: x@example.test per Anna");
  });

  it("a direction mark in a name does not turn the rest of the page around", () => {
    const { html, text } = render({}, { people: [{ firstName: "Anna\u202E", category: "adult" }] });
    expect(`${html}${text}`).not.toContain("\u202E");
  });

  it("a quote in the link stays inside the attribute", () => {
    expect(render({ url: `${URL_}?a="><script>` }).html).not.toContain("<script>");
  });
});

describe("subject", () => {
  it("starts with 'Aggiornato: ' only when the data changed", () => {
    expect(guestInviteSubject("Party di Jolanda", true)).toBe("Aggiornato: Party di Jolanda");
    expect(guestInviteSubject("Aggiornato: Party di Jolanda", true)).toBe("Aggiornato: Party di Jolanda");
    expect(render({ updated: true }).subject).toMatch(/^Aggiornato: Jolanda e Tito si sposano/);
    expect(render().subject).not.toContain("Aggiornato");
  });

  it("many long names: the subject is cut at a name, the message has them all", () => {
    const names = Array.from({ length: 30 }, (_, i) => `Maria Grazia Numero${i}`);
    const { subject, html, text } = render(
      { subject: `L'invito per ${names.join(", ")}`, updated: true },
      { people: names.map((firstName) => ({ firstName, category: "adult" as const })) },
    );
    expect([...subject].length).toBeLessThanOrEqual(250);
    expect(subject).toMatch(/^Aggiornato: L'invito per Maria Grazia.*[^,\s]…$/);
    for (const name of names) {
      expect(html).toContain(name);
      expect(text).toContain(name);
    }
  });

  it("a normal family is never cut", () => {
    expect(render().subject).toBe("Jolanda e Tito si sposano: l'invito per Marta, Luca, Sofia, Leo e Nina");
  });
});

it("text on the glass is readable over the lights of every style, and on the dark sheet", () => {
  const { light, dark } = GUEST_INVITE_TONES;
  for (const { palettes } of Object.values(STYLES)) {
    for (const { colors } of palettes) {
      for (const ground of underText(light.sheet, letterLights(colors))) {
        for (const color of [light.ink, light.soft, light.link]) {
          expect(contrastRatio(color, ground), `${color} on ${ground}`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        }
      }
    }
  }
  for (const color of [dark.ink, dark.soft, dark.link]) {
    expect(contrastRatio(color, dark.sheet)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  }
});

it("the button keeps an edge in the light colour of the style: on the dark sheet a dark button would be lost", () => {
  for (const [style, { event, palettes }] of Object.entries(STYLES)) {
    palettes.forEach(({ colors: { bg, accent } }, i) => {
      const { html } = render({}, { style: style as StyleId, palette: (i + 1) as PaletteNumber }, event);
      expect(html).toMatch(new RegExp(`bgcolor="${accent}" style="[^"]*;border:1px solid ${bg}"`));
      const seen = [bg, accent].map((color) => contrastRatio(color, GUEST_INVITE_TONES.dark.sheet));
      expect(Math.max(...seen), `${style} ${i + 1}`).toBeGreaterThanOrEqual(3);
    });
  }
});

it("the whole message: one address, the couple as sender, the reservation as key, the GIF as `invito`", () => {
  const rendered = render();
  const gif = new Uint8Array([1, 2, 3]);
  const message = guestInviteMessage({
    to: "anna@example.test",
    rendered,
    content: sampleContent("wedding", { first: 2 }),
    gif,
    sendId: "s-1",
  });
  expect(message).toEqual({
    to: "anna@example.test",
    ...rendered,
    fromName: "Tito e Jolanda",
    idempotencyKey: "r2y-guest/s-1",
    attachments: [{ filename: "invito.gif", contentType: "image/gif", content: gif, cid: "invito" }],
  });
});
