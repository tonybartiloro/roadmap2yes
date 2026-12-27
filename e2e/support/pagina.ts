import { expect } from "./fixtures";
import { chooseLook, seedInvited, sendInvite, type InvitedFamily } from "./inviti";
import { chooseLocation, type SeededWedding } from "./seed";

/**
 * Helpers of the wedding page specs (FEAT-2026-039). Invented data only. The address search and the map tiles of the
 * main server are the local stand-in (`tests/support/map-stand-in`).
 */

export const VENUE = "Villa dei Cipressi";
export const ADDRESS = "Via delle Querce 12, Fiesole";
export const POINT = { lat: 43.8069, lon: 11.2932 } as const;
export const STORY = "Ci siamo conosciuti a una cena di amici e da lì non ci siamo più spostati.";
export const DRESS = "Elegante, ma comodo per ballare.";
export const PARKING = "Il parcheggio è lungo il viale.";

/** A family with its invitation sent: ceremony 16.37, party 22.43, at Villa dei Cipressi. */
export async function seedPage(
  options: Parameters<typeof seedInvited>[0] = {},
): Promise<InvitedFamily> {
  const f = await seedInvited({ names: ["Anna", "Luca"], ...options, place: false, sent: false });
  await chooseLocation(f.w, VENUE, "Fiesole");
  await chooseLook(f.w, { ceremony_time: "16:37", party_time: "22:43" });
  await sendInvite(f.w, f.link);
  return f;
}

/** Writes parts through the app's own calls and switches them on (the screens have their own test). */
export async function writeParts(w: SeededWedding): Promise<void> {
  const db = w.wedding.founderClient;
  const parts = [
    ["place", { body: ADDRESS, note: PARKING, ...POINT }],
    ["story", { body: STORY }],
    ["dress", { body: DRESS, colours: [{ name: "Salvia", hex: "#8fa07c" }] }],
  ] as const;
  for (const [part, fields] of parts) {
    const saved = await db.rpc("wedding_page_save", {
      p_part: part,
      p_expected_version: 0,
      p_fields: fields as never,
    });
    expect(saved.error, `save ${part}`).toBeNull();
    const shown = await db.rpc("wedding_page_show", { p_part: part, p_visible: true });
    expect(shown.error, `show ${part}`).toBeNull();
  }
}
