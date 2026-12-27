import { describe, expect, it } from "vitest";
import { navigationLinks } from "./navigation";

const hrefs = (lat: number | null, lon: number | null, address = "Via delle Querce 12, Fiesole") =>
  navigationLinks({ address, lat, lon }).map((link) => link.href);

describe("navigationLinks", () => {
  it("goes to the point the couple confirmed", () => {
    expect(hrefs(43.8069, 11.2928)).toEqual([
      "https://www.google.com/maps/dir/?api=1&destination=43.8069%2C11.2928",
      "https://maps.apple.com/?daddr=43.8069%2C11.2928",
      "https://waze.com/ul?ll=43.8069%2C11.2928&navigate=yes",
    ]);
  });

  it.each([
    [null, null],
    [43.8069, null],
  ])("without the point (%s, %s) goes to the written address", (lat, lon) => {
    const to = "Via%20delle%20Querce%2012%2C%20Fiesole";
    expect(hrefs(lat, lon)).toEqual([
      `https://www.google.com/maps/dir/?api=1&destination=${to}`,
      `https://maps.apple.com/?daddr=${to}`,
      `https://waze.com/ul?q=${to}&navigate=yes`,
    ]);
  });

  it("zero is a coordinate, and odd characters cannot add parameters", () => {
    expect(hrefs(0, 0)[2]).toBe("https://waze.com/ul?ll=0%2C0&navigate=yes");
    for (const href of hrefs(null, null, "Casa & orto #2?x=1"))
      expect(href).toContain("Casa%20%26%20orto%20%232%3Fx%3D1");
  });

  it("names the three apps in order", () => {
    expect(
      navigationLinks({ address: "x", lat: null, lon: null }).map((link) => link.label),
    ).toEqual(["Google", "Apple", "Waze"]);
  });
});
