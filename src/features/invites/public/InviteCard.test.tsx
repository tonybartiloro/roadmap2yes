import { createHash } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { STYLES, sampleContent, type StyleId } from "@/domain/invites";
import { InviteCard } from "./InviteCard";

vi.mock("../fonts", () => ({ inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "fonts" }));

/** SHA-256 of the whole HTML, taken before FEAT-2026-028 touched the card: invitations do not change (AC8).
 * Champagne taken again by FEAT-2026-039: its first palette has new colours. */
const BEFORE: Readonly<Record<StyleId, string>> = {
  ceralacca: "0575a7b25138b2aa248da78c623d108e574ff4d27e6b6d1b4640b5e17a4949d9",
  champagne: "e54dc99f7b729d7096ce8063cc35020ce8bbc78da851ebdb7420a76dcf5b2cce",
  fedi: "1113a80a63b4f83453554f00c0bc0f3d7c90797eed03e1314737cddc100c4d12",
  fioritura: "6f7e51554450b90b4c9a3a869f86217d3f9088b09a3ead40e29d1de8338ab3a8",
  luci: "cf031e74f035dbedb5e82e13256d79348afbbd0aed9f3fb654710a84323efda9",
  "nero-oro": "a51a24e537ebc1b661daedaa722d44dde80b1f2928832ddfa967288894f17b4b",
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
