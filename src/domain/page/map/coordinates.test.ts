import { describe, expect, it } from "vitest";
import { parsePoint } from "./coordinates";

const ok = (lat: number, lon: number, outsideItaly = false) => ({
  status: "ok",
  point: { lat, lon },
  outsideItaly,
});

describe("parsePoint", () => {
  it.each([
    ["43.80, 11.29", ok(43.8, 11.29)],
    ["  43.8069,11.2932 ", ok(43.8069, 11.2932)],
    ["43.8069 11.2932", ok(43.8069, 11.2932)],
    ["43,8069, 11,2932", ok(43.8069, 11.2932)],
    ["43,8069 11,2932", ok(43.8069, 11.2932)],
    ["43,8069; 11,2932", ok(43.8069, 11.2932)],
  ])("reads %s", (text, expected) => {
    expect(parsePoint(text)).toEqual(expected);
  });

  it("says when the point is outside Italy, as with swapped numbers", () => {
    expect(parsePoint("11.2932, 43.8069")).toEqual(ok(11.2932, 43.8069, true));
    expect(parsePoint("48.8566, 2.3522")).toEqual(ok(48.8566, 2.3522, true));
  });

  it.each([
    "https://www.google.com/maps/place/Fiesole/@43.81,11.30,15z/data=!3m1!4b1!4m6!3m5!8m2!3d43.8069!4d11.2932",
    "https://www.google.it/maps/@43.8069,11.2932,15z",
    "https://maps.google.com/?q=43.8069,11.2932",
    "https://www.google.com/maps/search/43.8069,+11.2932?entry=tts",
    "https://www.google.com/maps/search/?api=1&query=43.8069%2C11.2932",
    "google.com/maps?ll=43.8069,11.2932&z=15",
  ])("reads the long link %s", (link) => {
    expect(parsePoint(link)).toEqual(ok(43.8069, 11.2932));
  });

  it.each([
    "https://maps.app.goo.gl/AbCdEf12345",
    "maps.app.goo.gl/AbCdEf12345",
    "https://goo.gl/maps/AbCdEf",
  ])("says that %s is a short link", (link) => {
    expect(parsePoint(link)).toEqual({ status: "short_link" });
  });

  it.each([
    "",
    "Via delle Querce 12, Fiesole",
    "43,80",
    "91, 11",
    "43, 200",
    "https://example.test/maps/@43.8069,11.2932,15z",
    "https://google.com.example.test/maps/@43.8069,11.2932,15z",
    "https://www.google.com/maps/place/Fiesole",
    "https://www.google.com/%E0%A4%A",
    "9".repeat(5000),
  ])("cannot read %s", (text) => {
    expect(parsePoint(text)).toEqual({ status: "unreadable" });
  });
});
