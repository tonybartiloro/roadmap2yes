import type { Locator, Page } from "@playwright/test";
import { seenMark } from "@/features/invites/email/seen";
import { sql } from "../../tests/acceptance/support/sql";
import { loginAs } from "./auth";
import { PIXEL_CALLS } from "./chat";
import { expect, serviceClient, uniqueIp } from "./fixtures";
import { tapOwned } from "./hydration";
import { openInvitationChoice } from "./guests";
import { seedInvited, type InvitedFamily } from "./inviti";
import { APP_MAILPIT_URL, listMessagesTo } from "./mailbox";

/**
 * The invitation by email (FEAT-2026-026, T30). What a test says arrived is read from the Mailpit: subject, text, image,
 * link, sender, addresses. Every wedding of these tests has addresses of its own, so a count is a count of its emails.
 */

/**
 * The animation of the emails without its pixels, for a browser with no graphics card (CI): the scene is built, all its
 * frames go through the palette and the encoder, and the file is a real GIF that the server accepts. Only the calls that
 * move pixels do nothing, and a frame is one flat colour made from the TEXTS the scene has written (names, date, place):
 * two cards with other names or another date have another colour (`gifColour`). The real pictures are looked at by
 * `inviti.gif.desktop.spec.ts`.
 */
export async function flatGif(page: Page): Promise<void> {
  await page.addInitScript((calls) => {
    for (const name of calls) {
      Object.defineProperty(WebGL2RenderingContext.prototype, name, {
        configurable: true,
        value: () => {},
      });
    }
    // `__gifs`: how many animations are finished
    const counter = window as unknown as { __gifs: number };
    counter.__gifs = 0;
    window.File = new Proxy(File, {
      construct(target, args: ConstructorParameters<typeof File>) {
        if (args[1] === "invito.gif") counter.__gifs += 1;
        return new target(...args);
      },
    });
    let written = "";
    const seen = new WeakSet<HTMLCanvasElement>();
    const colours = new WeakMap<HTMLCanvasElement, ImageData>();
    const pen = CanvasRenderingContext2D.prototype;
    const { drawImage, fillText, getImageData } = pen;
    const isSmall = (c: { width: number; height: number }) => c.width === 600 && c.height === 750;
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value(this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        if (kind === "webgl2" && !seen.has(this)) {
          seen.add(this);
          written = ""; // a new scene: animations are made one at a time
        }
        return (getContext as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      },
    });
    pen.fillText = function (text: string, ...rest: [number, number, number?]) {
      written += `${text}\n`;
      return fillText.call(this, text, ...rest);
    };
    pen.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
      if (isSmall(this.canvas)) return;
      return (drawImage as (...b: unknown[]) => void).apply(this, a);
    } as typeof drawImage;
    pen.getImageData = function (x: number, y: number, w: number, h: number, options?: ImageDataSettings) {
      if (!isSmall(this.canvas) || w !== 600) return getImageData.call(this, x, y, w, h, options);
      let frame = colours.get(this.canvas);
      if (!frame) {
        let hash = 7;
        for (const letter of written) hash = (Math.imul(hash, 31) + letter.codePointAt(0)!) >>> 0;
        frame = new ImageData(600, 750);
        // 5-6-5 bits, as the encoder reads them: two colours nearer than that would be one
        const word =
          (0xff000000 |
            ((hash & 31) << 3) |
            (((hash >> 5) & 63) << 10) |
            (((hash >> 11) & 31) << 19)) >>>
          0;
        new Uint32Array(frame.data.buffer).fill(word);
        colours.set(this.canvas, frame);
      }
      return frame;
    };
  }, PIXEL_CALLS);
}

/**
 * The real animation, with real pixels in the pictures that are looked at: the eleven the palettes are made from, the first,
 * the last and one every twelve. The others repeat the one before. Without a graphics card a picture takes more than two
 * seconds, and all of them more than the five minutes after which the app gives up. All the pictures:
 * `E2E_GIF_ALL=1`, on a computer with a graphics card.
 */
export async function fewPictures(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const SAMPLES = 11;
    const FRAMES = 70;
    let shot = 0;
    const real = () => {
      const frame = (shot - SAMPLES) % FRAMES;
      return shot < SAMPLES || frame % 12 === 0 || frame === FRAMES - 1;
    };
    const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    // what loads (textures, buffers) always goes through
    for (const name of ["clear", "drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "blitFramebuffer"]) {
      const call = gl[name]!;
      Object.defineProperty(gl, name, {
        configurable: true,
        value(this: WebGL2RenderingContext, ...a: unknown[]) {
          return real() ? call.apply(this, a) : undefined;
        },
      });
    }
    const pen = CanvasRenderingContext2D.prototype;
    const { drawImage } = pen;
    pen.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
      const isPicture = this.canvas.width === 600 && this.canvas.height === 750;
      const draw = !isPicture || real();
      if (isPicture) shot += 1;
      if (draw) (drawImage as (...b: unknown[]) => void).apply(this, a);
    } as typeof drawImage;
  });
}

/** The first colour of a GIF: with `flatGif` it says which texts the animation was drawn from. */
export const gifColour = (gif: Uint8Array): string =>
  Buffer.from(gif.subarray(13, 16)).toString("hex");

// ------------------------------------------------------------------------------------------ the wedding

/** An address only this wedding has. */
export const addressOf = (f: Pick<InvitedFamily, "w">, name: string): string =>
  `${name.toLowerCase().replaceAll(" ", ".")}.${f.w.weddingId.slice(0, 8)}@example.test`;

/** `null` takes the address away. */
export async function setAddress(
  f: Pick<InvitedFamily, "w">,
  id: string,
  address: string | null,
): Promise<void> {
  const r = await f.w.wedding.founderClient.from("guests").update({ email: address }).eq("id", id);
  if (r.error) throw new Error(`seed: address: ${r.error.message}`);
}

/** `seedInvited` with a link never sent and an address of its own for everybody. */
export async function seedEmails(
  options: Parameters<typeof seedInvited>[0] = {},
): Promise<InvitedFamily> {
  const f = await seedInvited({ sent: false, ...options });
  await Promise.all(f.ids.map((id, i) => setAddress(f, id, addressOf(f, f.names[i]!))));
  return f;
}

/** People on their own, each with an address and no link: the "Manda a tutti" of a couple that begins. */
export async function seedAlone(
  names: readonly string[],
  options: Parameters<typeof seedInvited>[0] = {},
): Promise<InvitedFamily & { byName: Record<string, string> }> {
  const f = await seedInvited({ names: ["Leo"], groupName: "Gruppo Vuoto", sent: false, ...options });
  const db = f.w.wedding.founderClient;
  // the group of the seed is nobody's
  await db.rpc("rsvp_revoke_link", { p_link_id: f.link.linkId });
  const gone = await db
    .from("guests")
    .update({ deleted_at: new Date().toISOString() })
    .in("id", f.ids);
  if (gone.error) throw new Error(gone.error.message);
  const added = await serviceClient()
    .from("guests")
    .insert(
      names.map((name) => ({
        wedding_id: f.w.weddingId,
        first_name: name,
        last_name: "Esempio",
        category: "adult",
        email: addressOf(f, name),
      })),
    )
    .select("id, first_name");
  if (added.error) throw new Error(`seed: alone: ${added.error.message}`);
  const byName = Object.fromEntries(added.data.map((g) => [g.first_name, g.id]));
  return { ...f, byName, ids: names.map((n) => byName[n]!), names: [...names] };
}

/** The couple on Invitati, ready to send emails: the preview of the tab stays still, the animations have no pixels. */
export async function enterEmails(
  page: Page,
  f: Pick<InvitedFamily, "w">,
  options: { partner?: "A" | "B"; realGif?: boolean } = {},
): Promise<void> {
  if (!options.realGif) await flatGif(page);
  else if (process.env["E2E_GIF_ALL"] !== "1") await fewPictures(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, options.partner === "B" ? f.w.partnerB!.user : f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await expect(page.getByRole("button", { name: "Altro", exact: true })).toBeVisible();
}

export async function saveText(
  f: Pick<InvitedFamily, "w">,
  event: "wedding" | "party",
  field: "phrase" | "subject" | "email",
  value: string,
): Promise<void> {
  const db = f.w.wedding.founderClient;
  const old = await db
    .from("invite_texts")
    .select("version")
    .eq("event", event)
    .eq("field", field)
    .maybeSingle();
  const saved = await db.rpc("invite_text_save", {
    p_event: event,
    p_field: field,
    p_expected_version: old.data?.version ?? 0,
    p_value: value,
  });
  if (saved.error) throw new Error(`seed: text: ${saved.error.message}`);
}

/** Leaves room for `left` more emails today: the others left an hour ago. */
export function useUpLimit(f: Pick<InvitedFamily, "w">, left: number, service = "smtp", cap = 300): void {
  sql(
    `insert into private.invite_email_slots (send_id, wedding_id, service, at)
     select gen_random_uuid(), '${f.w.weddingId}', '${service}', now() - interval '1 hour' - n * interval '1 second' from generate_series(1, ${cap - left}) n`,
  );
}

/** The cards of a link as the browser would draw them now. */
async function cardsOf(f: Pick<InvitedFamily, "w">, linkId: string) {
  const read = await f.w.wedding.founderClient.rpc("invite_prepare", { p_link_id: linkId });
  if (read.error) throw new Error(`seed: prepare: ${read.error.message}`);
  return read.data as Record<"wedding" | "party", ({ hash: string } & Record<string, unknown>) | null>;
}

const PHRASE = "Con gioia {vi} invitiamo al nostro matrimonio";

/** The invitation left in chat, with its video: mark and copy as the sheet writes them. */
export async function sentInChat(f: Pick<InvitedFamily, "w">, linkId: string): Promise<void> {
  const cards = await cardsOf(f, linkId);
  const drawn = Object.fromEntries(
    Object.entries(cards).map(([event, card]) => [event, card && { ...card, phrase: PHRASE }]),
  );
  const sent = await f.w.wedding.founderClient.rpc("invite_mark_sent", {
    p_link_id: linkId,
    p_channel: "video",
    p_drawn: drawn as never,
    p_message: "Ciao {nomi}! {link}",
  });
  if (sent.error) throw new Error(`seed: sent in chat: ${sent.error.message}`);
}

/**
 * An email of before in the ledger, through the same two calls as the route: `leaving` is a reservation nobody has
 * closed yet, `forgotten` the same one three minutes later. Returns the id of the send.
 */
export async function emailedBefore(
  f: Pick<InvitedFamily, "w">,
  linkId: string,
  guestId: string,
  outcome: "sent" | "leaving" | "forgotten" | `failed:${string}` | `uncertain:${string}`,
): Promise<string> {
  const db = f.w.wedding.founderClient;
  const claim = await db.rpc("invite_email_claim", {
    p_link_id: linkId,
    p_event: "wedding",
    p_guest_id: guestId,
    p_hash: (await cardsOf(f, linkId)).wedding!.hash,
    p_texts: { subject: "L'invito di {sposi}", message: "Ciao {nomi}", phrase: PHRASE },
    p_service: "smtp",
  });
  const made = claim.data as { state: string; send_id: string; key: string } | null;
  if (made?.state !== "claimed") {
    throw new Error(`seed: email: ${claim.error?.message ?? JSON.stringify(made)}`);
  }
  if (outcome === "leaving") return made.send_id;
  if (outcome === "forgotten") {
    grownOld(made.send_id);
    return made.send_id;
  }
  const [status, reason] = outcome.split(":") as [string, string?];
  const settled = await db.rpc("invite_email_settle", {
    p_send_id: made.send_id,
    p_key: made.key,
    p_status: status,
    ...(reason ? { p_reason: reason } : {}),
  });
  if (settled.error) throw new Error(`seed: settle: ${settled.error.message}`);
  return made.send_id;
}

/** The smallest file the route takes for the animation: 600 x 750, one picture of one point. */
const TINY_GIF = Buffer.from([
  ...Buffer.from("GIF89a"), 0x58, 2, 0xee, 2, 0x80, 0, 0, 250, 240, 230, 120, 20, 40,
  0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0, 0x3b,
]); // prettier-ignore

/**
 * One request to the route as the browser of who is logged in on `page` makes it, for the outcomes that do not need the
 * screen. The words are the default ones.
 */
export async function postEmail(
  page: Page,
  f: Pick<InvitedFamily, "w">,
  to: { linkId: string; guestId: string; address: string },
  after = "",
): Promise<Record<string, unknown>> {
  const { origin } = new URL(page.url());
  const response = await page.request.post(`${origin}/api/inviti/email`, {
    headers: { origin },
    timeout: 60_000,
    multipart: {
      linkId: to.linkId,
      event: "wedding",
      guestId: to.guestId,
      hash: (await cardsOf(f, to.linkId)).wedding!.hash,
      after,
      seen: seenMark({ subject: null, email: null, responsesUntil: null }, to.address),
      gif: { name: "invito.gif", mimeType: "image/gif", buffer: TINY_GIF },
    },
  });
  return (await response.json()) as Record<string, unknown>;
}

/** Three minutes go by for a reservation nobody closed. */
export function grownOld(sendId: string): void {
  sql(
    `update public.sent_invites set claimed_at = claimed_at - interval '3 minutes' where id = '${sendId}'`,
  );
}

/** What the database says of the emails of a wedding, oldest first: "Anna sent", "Luca failed:address". */
export function emailLedger(f: Pick<InvitedFamily, "w">): string[] {
  const read = sql(
    `select string_agg(coalesce(p.first_name, '-'), '+' order by p.position) || ' ' || private.invite_email_status(s) || coalesce(':' || s.reason, '')
     from public.sent_invites s join public.sent_invite_people p on p.sent_id = s.id and p.address is not null
     where s.wedding_id = '${f.w.weddingId}' and s.channel = 'email' group by s.id order by s.mark`,
  );
  return read === "" ? [] : read.split("\n");
}

// ------------------------------------------------------------------------------------------ what arrived

export type GuestMail = {
  subject: string;
  html: string;
  text: string;
  from: { Name: string; Address: string };
  /** Everybody the message names, whatever the header. */
  everybody: string[];
  replyTo: string[];
  gif: Uint8Array;
};

type Party = { Name: string; Address: string };
type WholeMail = {
  Subject: string;
  HTML: string;
  Text: string;
  From: Party;
  To: Party[];
  Cc: Party[] | null;
  Bcc: Party[] | null;
  ReplyTo: Party[] | null;
  Inline: { ContentID: string; ContentType: string; PartID: string }[];
  Attachments: unknown[] | null;
};

/** The emails that arrived at one address, oldest first, each with its one image. */
export async function mailsAt(address: string): Promise<GuestMail[]> {
  const found = await listMessagesTo(address);
  return Promise.all(
    found.toReversed().map(async ({ ID }) => {
      const one = `${APP_MAILPIT_URL}/api/v1/message/${ID}`;
      const mail = (await (await fetch(one)).json()) as WholeMail;
      expect(mail.Inline.map((i) => `${i.ContentID} ${i.ContentType}`)).toEqual([
        "invito image/gif",
      ]);
      expect(mail.Attachments ?? []).toEqual([]);
      const image = await fetch(`${one}/part/${mail.Inline[0]!.PartID}`);
      return {
        subject: mail.Subject,
        html: mail.HTML.replaceAll("\r\n", "\n").trim(),
        text: mail.Text.replaceAll("\r\n", "\n"),
        from: mail.From,
        everybody: [...mail.To, ...(mail.Cc ?? []), ...(mail.Bcc ?? [])].map((p) => p.Address),
        replyTo: (mail.ReplyTo ?? []).map((p) => p.Address),
        gif: new Uint8Array(await image.arrayBuffer()),
      };
    }),
  );
}

/** How many emails arrived for each of these names, as `{ Anna: 1, Luca: 0 }`. */
export async function mailCounts(
  f: Pick<InvitedFamily, "w">,
  names: readonly string[],
): Promise<Record<string, number>> {
  const counts = await Promise.all(
    names.map(async (name) => [name, (await listMessagesTo(addressOf(f, name))).length] as const),
  );
  return Object.fromEntries(counts);
}

// ------------------------------------------------------------------------------------------ one person

export const emailSheet = (page: Page) => page.getByTestId("send-email");
export const sendButton = (sheet: Locator) =>
  sheet.getByRole("button", { name: /^(Manda per email|Manda di nuovo|Riprova)$/ });

/** "Manda per email" of a recipient, from its row. */
export async function openEmailSheet(page: Page, name: string): Promise<Locator> {
  // a group's button is in its open header; a person's is in their sheet, without their name
  await openInvitationChoice(page, name, `Manda per email a ${name}`, /^Manda per email/);
  const sheet = emailSheet(page);
  // with the real animation and no graphics card the page is still for some seconds
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  return sheet;
}

export type Shown = { from: string; subject: string; html: string; gif: Uint8Array };

/** The preview on screen: the message as the frame has it, with the two changes of `previewDocument` taken back. */
export async function shownEmail(root: Locator): Promise<Shown> {
  const box = root.getByRole("region", { name: "Anteprima dell'email" });
  await expect(box).toBeVisible({ timeout: 30_000 });
  const document = (await box.locator("iframe").getAttribute("srcdoc"))!;
  const image = /src="data:image\/gif;base64,([^"]+)"/.exec(document)!;
  return {
    from: (await box.locator("dt:text-is('Da') + dd").textContent())!,
    subject: (await box.locator("dt:text-is('Oggetto') + dd").textContent())!,
    html: document
      .replace(image[0], 'src="cid:invito"')
      .replace('<base target="_blank">', "")
      .trim(),
    gif: new Uint8Array(Buffer.from(image[1]!, "base64")),
  };
}

/** What arrived is what was on screen: words, image, sender, and nobody else named. */
export function expectSame(mail: GuestMail, shown: Shown, to: string): void {
  expect(mail.subject).toBe(shown.subject);
  expect(mail.html).toBe(shown.html);
  expect(mail.from.Name).toBe(shown.from);
  expect(mail.everybody).toEqual([to]);
  expect(Buffer.compare(mail.gif, shown.gif), "the image is not the one of the preview").toBe(0);
}

// ------------------------------------------------------------------------------------------ "Manda a tutti"

export const allDialog = (page: Page) => page.getByTestId("email-all");
export const runAt = (page: Page) => page.getByTestId("run-at");
export const summaryOf = (page: Page) => page.getByTestId("run-summary");

export const TO_ALL = "Manda a tutti per email";
export const IN_CHAT = "In chat, uno alla volta";

/** "Manda gli inviti" of the Riepilogo, open: a sheet of buttons on a phone, a menu from 768 px. */
export async function openSendMenu(page: Page): Promise<Locator> {
  await tapOwned(page.getByTestId("invites-tab").getByRole("button", { name: "Manda gli inviti" }));
  const menu = page.getByRole("dialog", { name: "Manda gli inviti" }).or(page.getByRole("menu"));
  await expect(menu).toBeVisible();
  return menu;
}

/** One way to send in the open menu, whichever of the two shapes it has. */
export const sendEntry = (menu: Locator, name: string | RegExp) =>
  menu.getByRole("button", { name }).or(menu.getByRole("menuitem", { name }));

/** Inviti, "Manda gli inviti", then "Manda a tutti per email" or "Riprendi (N rimasti)". */
export async function openAll(page: Page, button: string | RegExp = TO_ALL): Promise<Locator> {
  await tapOwned(page.getByRole("tab", { name: "Inviti" }));
  await sendEntry(await openSendMenu(page), button).click();
  const dialog = allDialog(page);
  await expect(dialog.getByRole("heading", { name: "Mandare le email?" })).toBeVisible();
  await expect(dialog).not.toContainText("Guardo che cosa è già partito…");
  return dialog;
}

/** Groups of names, as "Senza indirizzo (1): Paolo". */
export const reasonsOf = (dialog: Locator): Promise<string[]> =>
  dialog.locator("details").evaluateAll((all) =>
    all.map((one) => {
      const label = one.querySelector("summary span")!.textContent!;
      return `${label}: ${[...one.querySelectorAll("li")].map((li) => li.textContent).join(", ")}`;
    }),
  );

/**
 * Holds the requests that send, so that "one is leaving" is a state and not a race. `before`: the server has not got it
 * yet; `after`: the server has done it, and its answer waits. What the test lets out: `go`, `drop` (no answer ever comes),
 * or an answer of the test's own, which the server never sees.
 */
export async function holdSends(page: Page, mode: "before" | "after" = "before") {
  type How = "go" | "drop" | Record<string, unknown>;
  const waiting: ((how: How) => void)[] = [];
  let open = false;
  await page.route("**/api/inviti/email", async (r) => {
    if (open) return r.fallback();
    const response = mode === "after" ? await r.fetch() : null;
    const how = await new Promise<How>((resolve) => waiting.push(resolve));
    if (how === "drop") return r.abort();
    if (how !== "go") return r.fulfill({ json: how });
    return response ? r.fulfill({ response }) : r.fallback();
  });
  const arrived = () => expect.poll(() => waiting.length, { timeout: 30_000 }).toBeGreaterThan(0);
  return {
    /** One is waiting, and stays there. */
    arrived,
    /** Lets the first one that waits go. */
    async next(how: How = "go") {
      await arrived();
      waiting.shift()!(how);
    },
    /** From now on nothing is held. */
    free() {
      open = true;
      for (const go of waiting.splice(0)) go("go");
    },
  };
}

/** The page goes to the background, or comes back, as when the screen is locked. */
export const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((now) => {
    const say = (name: string, value: unknown) =>
      Object.defineProperty(document, name, { configurable: true, get: () => value });
    say("hidden", now);
    say("visibilityState", now ? "hidden" : "visible");
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
