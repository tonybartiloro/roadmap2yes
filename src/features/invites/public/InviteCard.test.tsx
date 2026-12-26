import { createHash } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { STYLES, sampleContent, type StyleId } from "@/domain/invites";
import { InviteCard } from "./InviteCard";

vi.mock("../fonts", () => ({ inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "fonts" }));

/** SHA-256 of the whole HTML, taken before FEAT-2026-028 touched the card: invitations do not change (AC8).
 * Champagne taken again by FEAT-2026-039: its first palette has new colours. All taken again for its glass look:
 * compared with the old HTML, only the colour variables in `style` differ (`--inv-sheet`, `--inv-dawn`, ...). */
const BEFORE: Readonly<Record<StyleId, string>> = {
  ceralacca: "de3c0174a4572a5e21df4ce6b311bc139b9895853544c63a61400a214c12662b",
  champagne: "4bdbe2c46e3fb991e29ff92ef2ef332e5cd20b243b15b5ba50763ab2faf8753d",
  fedi: "53ed203672fd6045e6425976322168739360d29a234999286e04d837d6a7548a",
  fioritura: "704c4ba90a1d116782523730b1e3eeedfc28ee95d22999a45f40cebc841fc4fa",
  luci: "36b62dcd26d18ec65ae5e4bab52de457405deb467f5db2a7fe3f4c16a88b5ced",
  "nero-oro": "ce5f6351f36b1362767d847e984be8176084a9be78786a9cda7b4471f32c2f46",
};

const html = (style: StyleId) =>
  renderToStaticMarkup(<InviteCard content={sampleContent(STYLES[style].event, { style })} />);

describe("InviteCard", () => {
  it("renders every invitation exactly as before, in the six styles", () => {
    const now = Object.fromEntries(
      (Object.keys(STYLES) as StyleId[]).map((style) => [style, createHash("sha256").update(html(style)).digest("hex")]),
    );
    expect(now).toEqual(BEFORE);
  });

  it("leaves no line, empty, for a card without a place (save the date without a town)", () => {
    for (const style of Object.keys(STYLES) as StyleId[]) {
      const content = sampleContent(STYLES[style].event, { style });
      const without = renderToStaticMarkup(<InviteCard content={{ ...content, placeText: "" }} />);
      expect(without).not.toMatch(/<p[^>]*><\/p>/);
      expect(without).not.toContain("Fiesole");
    }
  });
});
