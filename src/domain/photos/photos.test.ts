import { describe, expect, it } from "vitest";
import {
  checkFile,
  cleanJpeg,
  cleanName,
  fileName,
  fromDay,
  guessType,
  MB,
  numberedNames,
  refusalText,
  occupiedText,
  sizeText,
  sniffMime,
  stateText,
  stripJpeg,
  untilDay,
} from "./index";

const limits = {
  allowVideos: true,
  maxPhotoBytes: 15 * MB,
  maxVideoBytes: 100 * MB,
  spaceLeft: 200 * MB,
};

describe("limits and refusals (AC4, AC6, BR13)", () => {
  it("accepts exactly the maximum and the space left, refuses one byte more", () => {
    expect(checkFile({ kind: "photo", bytes: 15 * MB }, limits)).toBeNull();
    expect(checkFile({ kind: "photo", bytes: 15 * MB + 1 }, limits)).toEqual({
      reason: "too_big",
      maxBytes: 15 * MB,
    });
    const tight = { ...limits, spaceLeft: 12 * MB };
    expect(checkFile({ kind: "photo", bytes: 12 * MB }, tight)).toBeNull();
    expect(checkFile({ kind: "photo", bytes: 12 * MB + 1 }, tight)).toEqual({
      reason: "no_space",
      spaceLeft: 12 * MB,
    });
  });

  it("refuses what is not a photo or video, and videos switched off", () => {
    expect(checkFile({ kind: null, bytes: 10 }, limits)).toEqual({ reason: "not_media" });
    expect(checkFile({ kind: "photo", bytes: 0 }, limits)).toEqual({ reason: "not_media" });
    expect(checkFile({ kind: "video", bytes: 10 }, { ...limits, allowVideos: false })).toEqual({
      reason: "videos_off",
    });
  });

  it("says what to do, with the sizes", () => {
    expect(
      refusalText({ reason: "too_big", maxBytes: 100 * MB }, { kind: "video", bytes: 140 * MB }),
    ).toBe(
      "Questo video è di 140\u00a0MB, il massimo è 100\u00a0MB. Accorcialo dal telefono e riprova",
    );
    expect(
      refusalText({ reason: "no_space", spaceLeft: 12 * MB }, { kind: "photo", bytes: 14 * MB }),
    ).toBe("Ti restano 12\u00a0MB: questa foto è di 14\u00a0MB");
    expect(refusalText({ reason: "no_space", spaceLeft: 0 }, { kind: "photo", bytes: 1 })).toMatch(
      /^Hai finito il tuo spazio/,
    );
    expect(refusalText({ reason: "not_media" }, { kind: null, bytes: 1 })).toBe(
      "Si possono caricare solo foto e video",
    );
    expect(refusalText({ reason: "videos_off" }, { kind: "video", bytes: 1 })).toBe(
      "Qui si caricano solo foto",
    );
    expect(refusalText({ reason: "too_many" }, { kind: "photo", bytes: 1 })).toContain("300");
  });

  it("never rounds a refused file down to the maximum", () => {
    expect(sizeText(15 * MB + 1)).toBe("15,1\u00a0MB");
    expect(sizeText(12_990_000, "down")).toBe("12,9\u00a0MB");
    expect(sizeText(340_000)).toBe("340\u00a0KB");
    expect(sizeText(1_500 * MB)).toBe("1,5\u00a0GB");
  });

  it("says the space taken in MB while it is under 0,1 GB (QA-5)", () => {
    expect(occupiedText(185_000, 15_100 * MB)).toBe("185\u00a0KB di 15,1\u00a0GB occupati");
    expect(occupiedText(2_400 * MB, 15_100 * MB)).toBe("2,4 di 15,1\u00a0GB occupati");
    expect(occupiedText(0, 10_000 * MB)).toBe("0 di 10\u00a0GB occupati");
  });
});

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string" ? [...part].map((char) => char.charCodeAt(0)) : part,
    ),
  );
const ftyp = (major: string, ...brands: string[]) =>
  bytes([0, 0, 0, 16 + brands.length * 4], "ftyp", major, [0, 0, 0, 0], brands.join(""));

describe("the type, from the bytes (BR13)", () => {
  it.each([
    ["image/jpeg", bytes([0xff, 0xd8, 0xff, 0xe0], "\0\x10JFIF\0\x01")],
    ["image/png", bytes([0x89], "PNG\r\n", [0x1a, 0x0a], "\0\0\0\rIHDR")],
    ["image/gif", bytes("GIF89a", [1, 0, 1, 0, 0, 0])],
    ["image/webp", bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 ")],
    ["image/heic", ftyp("heic", "mif1", "heic")],
    ["image/heic", ftyp("mif1", "heic")],
    ["image/avif", ftyp("avif", "mif1")],
    ["image/avif", ftyp("mif1", "avif")],
    ["video/mp4", ftyp("isom", "isom", "mp42")],
    ["video/mp4", ftyp("mp42", "isom")],
    ["video/quicktime", ftyp("qt  ", "qt  ")],
    ["video/3gpp", ftyp("3gp4", "isom")],
  ])("%s", (mime, head) => {
    expect(sniffMime(head)).toBe(mime);
  });

  it("refuses pages, drawings, sound and anything short", () => {
    for (const head of [
      bytes("<!doctype html><script></script>"),
      bytes('<svg xmlns="http://www.w3.org/2000/svg">'),
      bytes('<?xml version="1.0"?><svg/>'),
      ftyp("M4A ", "isom"),
      bytes("%PDF-1.7\n%....."),
      bytes("PK", [3, 4], "........"),
      bytes([0xff, 0xd8]),
    ]) {
      expect(sniffMime(head)).toBeNull();
    }
  });

  it("guesses before sending, also when the phone gives no type", () => {
    expect(guessType("IMG_1.HEIC", "")).toEqual({ kind: "photo", mime: "image/heic" });
    expect(guessType("a.MOV", "video/quicktime")).toEqual({
      kind: "video",
      mime: "video/quicktime",
    });
    expect(guessType("a.svg", "image/svg+xml")).toBeNull();
    // only what the content check accepts, under the other names phones use
    expect(guessType("a.webm", "video/webm")).toBeNull();
    expect(guessType("a.ico", "image/x-icon")).toBeNull();
    expect(guessType("a.m4v", "video/x-m4v")).toEqual({ kind: "video", mime: "video/mp4" });
    expect(guessType("a.jpg", "image/pjpeg")).toEqual({ kind: "photo", mime: "image/jpeg" });
    expect(guessType("a.jpg", "text/html")).toBeNull();
    expect(guessType("documento", "")).toBeNull();
  });
});

const jpeg = (...segments: number[][]) =>
  bytes(
    [0xff, 0xd8],
    ...segments,
    [0xff, 0xda, 0, 4, 1, 2, 0x3f, 0xff, 0x00, 0xff, 0xd0, 7],
    [0xff, 0xd9],
  );
const app = (marker: number, text: string) => [...bytes([0xff, marker, 0, text.length + 2], text)];

describe("previews carry no place (BR10)", () => {
  const jfif = app(0xe0, "JFIF\0\x01\x01");
  const icc = app(0xe2, "ICC_PROFILE\0\x01");

  it("accepts a plain JPEG, with its colour profile", () => {
    expect(cleanJpeg(jpeg(jfif, icc))).toBe(true);
    expect(stripJpeg(jpeg(jfif, icc))).toEqual(jpeg(jfif, icc));
  });

  it.each([
    ["Exif", app(0xe1, "Exif\0\0II")],
    ["XMP", app(0xe1, "http://ns.adobe.com/xap/1.0/\0<x/>")],
    ["IPTC", app(0xed, "Photoshop 3.0\0")],
    ["other pictures", app(0xe2, "MPF\0II")],
    ["a comment", app(0xfe, "Castelvecchio")],
  ])("refuses %s, and the phone can remove it", (_what, segment) => {
    const dirty = jpeg(jfif, segment);
    expect(cleanJpeg(dirty)).toBe(false);
    expect(stripJpeg(dirty)).toEqual(jpeg(jfif));
  });

  it("refuses bytes after the end, a cut file and what is not a JPEG", () => {
    expect(cleanJpeg(bytes([...jpeg(jfif)], "Exif"))).toBe(false);
    expect(cleanJpeg(jpeg(jfif).subarray(0, -2))).toBe(false);
    expect(cleanJpeg(bytes([0x89], "PNG"))).toBe(false);
    expect(stripJpeg(bytes("ciao"))).toBeNull();
  });
});

describe("names (BR5) and files", () => {
  it("keeps 2 to 40 characters, single spaces", () => {
    expect(cleanName("  Anna   Maria ")).toBe("Anna Maria");
    expect(cleanName("A")).toBeNull();
    expect(cleanName("x".repeat(41))).toBeNull();
    expect(cleanName("x".repeat(40))).toHaveLength(40);
  });

  it("numbers the same name in the order of arrival", () => {
    const names = numberedNames([
      { id: "1", name: "Anna" },
      { id: "2", name: "Luca" },
      { id: "3", name: "anna" },
    ]);
    expect([...names.values()]).toEqual(["Anna", "Luca", "anna (2)"]);
  });

  it("names a file by Rome time, person and number", () => {
    const at = new Date("2027-06-12T16:40:00Z");
    expect(fileName({ at, name: "Anna", n: 12, mime: "image/jpeg" })).toBe(
      "2027-06-12_18-40_Anna_0012.jpg",
    );
    expect(fileName({ at, name: "../Nicolò d'Este/", n: 3, mime: "video/quicktime" })).toBe(
      "2027-06-12_18-40_Nicolò-d-Este_0003.mov",
    );
    expect(fileName({ at, name: null, n: 12345, mime: "text/plain" })).toBe(
      "2027-06-12_18-40_Ospite_12345.bin",
    );
  });

  it("keeps the whole name under the 255 bytes of a disk (SEC3-3)", () => {
    const at = new Date("2027-06-12T16:40:00Z");
    const long = fileName({ at, name: "𐐀".repeat(160), n: 12345, mime: "image/jpeg" });
    expect(new TextEncoder().encode(`${long}.parziale`).length).toBeLessThan(255);
    expect(long).toMatch(/_12345\.jpg$/);
    // a cut never leaves a hyphen before the number
    expect(fileName({ at, name: `${"a".repeat(49)} Rossi`, n: 1, mime: "image/jpeg" })).toBe(
      `2027-06-12_18-40_${"a".repeat(49)}_0001.jpg`,
    );
  });
});

describe("the page's states (AC2)", () => {
  it("writes days as they are said", () => {
    expect(fromDay("2027-06-11")).toBe("dall'11 giugno");
    expect(fromDay("2027-06-08")).toBe("dall'8 giugno");
    expect(fromDay("2027-06-01")).toBe("dal 1° giugno");
    expect(untilDay("2027-07-12")).toBe("fino al 12 luglio");
  });

  it("says one clear thing per state", () => {
    const open = { opensOn: "2027-06-11", couple: "Jolanda e Tito" };
    expect(stateText("not_open", open).title).toBe("Potrai caricare dall'11 giugno");
    expect(stateText("not_open", { opensOn: null, couple: "" }).text).toContain("gli sposi");
    expect(stateText("closed", open).text).toContain("chiedila a Jolanda e Tito");
    // Stopped and out of room read the same: the guest never learns why (BR12).
    expect(stateText("stopped", open)).toEqual(stateText("unavailable", open));
    expect(stateText("unavailable", open).text).toContain("restano sul telefono");
  });
});
