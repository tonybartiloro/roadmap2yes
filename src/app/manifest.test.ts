import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("web manifest icons", () => {
  const icons = manifest().icons ?? [];

  it("lists the three app icons with sizes and purpose", () => {
    expect(
      icons.map((i) => [i.src, i.sizes, i.type, i.purpose]),
    ).toEqual([
      ["/icons/icon-192.png", "192x192", "image/png", "any"],
      ["/icons/icon-512.png", "512x512", "image/png", "any"],
      ["/icons/icon-512-maskable.png", "512x512", "image/png", "maskable"],
    ]);
  });

  it("points to files that exist under public/", () => {
    for (const icon of icons) {
      expect(existsSync(join(process.cwd(), "public", icon.src))).toBe(true);
    }
  });
});
