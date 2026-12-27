/**
 * The test page of "Manda una prova" with everything a guest can see (FEAT-2026-039). Invented data only.
 * The tickets are sealed here the way `features/invites/test/ticket.ts` does (it cannot be imported: server only),
 * so that a ticket made BEFORE the wedding id can be opened too.
 */
import { createCipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { sql } from "../../tests/acceptance/support/sql";
import { expect } from "./fixtures";
import { writeParts, VENUE } from "./pagina";
import { addMoments, showProgramme } from "./programma";
import { addGiftItem, RSVP_SECRET, type SeededWedding } from "./seed";

export const CEREMONY = "Cerimonia nel chiostro";
export const DANCE = "Si balla in terrazza";
export const GIFT = "Servizio di piatti";

export type TicketOptions = { weddingId?: string; party?: boolean; date: string };

export function sealTicket({ weddingId, party = false, date }: TicketOptions): string {
  const label = "r2y-invite-test:v1";
  const data = {
    e: party ? "p" : "w",
    s: "ceralacca",
    c: 1,
    n: party ? ["Marta", "Paolo"] : ["Anna", "Luca"],
    k: "aa",
    o: ["Jolanda", "Tito"],
    d: date,
    t: party ? "22:43" : "16:37",
    l: [VENUE, "Fiesole"],
    f: null,
    r: null,
    h: "velluto",
    ...(weddingId
      ? { w: Buffer.from(weddingId.replaceAll("-", ""), "hex").toString("base64url") }
      : {}),
  };
  const nonce = randomBytes(12);
  const key = Buffer.from(hkdfSync("sha256", RSVP_SECRET, Buffer.alloc(0), label, 32));
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(`${label}\u0000page\u0000`, "utf8"));
  const plain = Buffer.from(JSON.stringify({ x: Date.now() + 71 * 3_600_000, d: data }), "utf8");
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([Buffer.of(1), nonce, body, cipher.getAuthTag()]).toString("base64url");
}

/** A drawing of a few streets, as the map engine would give it. */
const MAP = {
  v: 1,
  w: 720,
  h: 441,
  metres: 1600,
  center: { lat: 43.8069, lon: 11.2932 },
  paths: {
    green: "M40 40l180 0 0 120 -180 0z",
    water: "",
    river: "M0 380l240 -40 220 30 260 -50",
    buildings: "M300 180l60 0 0 40 -60 0z M400 250l50 0 0 30 -50 0z M250 260l40 0 0 50 -40 0z",
    minor: "M0 120l720 60 M180 0l60 441 M520 0l-40 441",
    main: "M0 300l360 -80 360 -40",
  },
  labels: [],
} as const;

/** A painted JPEG of this size, base64: the photos of the page without files in the repository. */
async function jpeg(page: Page, width: number, height: number): Promise<string> {
  return page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w!;
      canvas.height = h!;
      const c = canvas.getContext("2d")!;
      const sky = c.createLinearGradient(0, 0, 0, h!);
      sky.addColorStop(0, "#c9a27e");
      sky.addColorStop(1, "#5d6b4a");
      c.fillStyle = sky;
      c.fillRect(0, 0, w!, h!);
      c.fillStyle = "#3f4b33";
      for (let x = w! * 0.1; x < w!; x += w! * 0.18) {
        c.beginPath();
        c.ellipse(x, h! * 0.6, w! * 0.025, h! * 0.3, 0, 0, 7);
        c.fill();
      }
      return canvas.toDataURL("image/jpeg", 0.8).split(",")[1]!;
    },
    [width, height],
  );
}

/** Every part of the page written and on, a programme, a gift and the photos. `page` only paints the pictures. */
export async function fillWeddingPage(page: Page, w: SeededWedding): Promise<void> {
  const db = w.wedding.founderClient;
  await writeParts(w);
  const drawn = await db.rpc("wedding_page_save", {
    p_part: "place",
    p_expected_version: 1,
    p_fields: { map: MAP } as never,
  });
  expect(drawn.error, "map").toBeNull();
  for (const slot of ["cover", "story"] as const) {
    const saved = await db.rpc("wedding_page_image_save", {
      p_slot: slot,
      p_expected_version: 0,
      p_large: await jpeg(page, 1600, 1066),
      p_small: await jpeg(page, 1200, 800),
      p_width: 1600,
      p_height: 1066,
    });
    expect(saved.error, `photo ${slot}`).toBeNull();
  }
  const cover = await db.rpc("wedding_page_show", { p_part: "cover", p_visible: true });
  expect(cover.error, "show cover").toBeNull();
  await addMoments(w, [
    { starts: "16:37", title: CEREMONY, audience: "wedding" },
    { starts: "23:00", title: DANCE, audience: "party" },
    { starts: "23:30", title: "Taglio della torta", audience: "all" },
  ]);
  await showProgramme(w);
  await addGiftItem(w, { kind: "item", name: GIFT, amountCents: 12000 } as never);
  sql(`insert into public.photo_settings (wedding_id, enabled) values ('${w.weddingId}', true)`);
}

/** One line per table of the wedding: rows and a hash of them. Equal before and after = nothing was written. */
export function fingerprint(weddingId: string): string[] {
  const union = sql(
    `select string_agg(format('select %L || '' '' || count(*) || '' '' || md5(coalesce(string_agg(t::text, ''|'' order by t::text), '''')) from %I.%I t where wedding_id = %L', c.table_name, c.table_schema, c.table_name, '${weddingId}'), ' union all ')
     from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
     where c.column_name = 'wedding_id' and t.table_type = 'BASE TABLE' and c.table_schema in ('public', 'private')`,
  );
  const lines = sql(union).split("\n").sort();
  expect(lines.find((l) => l.startsWith("wedding_page_parts "))).not.toMatch(
    /^wedding_page_parts 0 /,
  );
  return lines;
}
