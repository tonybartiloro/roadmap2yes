import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 as nodeCrc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crc32, zipBlob, ZipTooBigError, type ZipEntry } from "./index";

const entry = (name: string, content: Uint8Array<ArrayBuffer>): ZipEntry => ({
  name,
  data: new Blob([content]),
  crc: crc32(content),
  modified: new Date(2027, 5, 12, 18, 40),
});

const random = (size: number) => {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = (i * 31 + (i >> 7)) & 0xff;
  return bytes;
};

describe("crc32", () => {
  it("is the one of zlib, also in chunks", () => {
    const bytes = random(10_000);
    expect(crc32(bytes)).toBe(nodeCrc32(bytes));
    expect(crc32(bytes.subarray(1234), crc32(bytes.subarray(0, 1234)))).toBe(crc32(bytes));
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe("zipBlob (AC14)", () => {
  const names = [
    "2027-06-12_18-40_Niccolò_0001.jpg",
    "2027-06-12_18-41_Zoë-Müller_0002.mp4",
  ] as const;

  it("makes a zip that unzip accepts, with names in UTF-8", async () => {
    const zip = new Uint8Array(
      await zipBlob([
        entry(names[0], random(70_000)),
        entry(names[1], random(3)),
        entry("vuoto.jpg", new Uint8Array()),
      ]).arrayBuffer(),
    );
    const folder = mkdtempSync(join(tmpdir(), "zip-test-"));
    try {
      const path = join(folder, "parte.zip");
      writeFileSync(path, zip);
      expect(execFileSync("unzip", ["-t", path]).toString()).toContain("No errors detected");
    } finally {
      rmSync(folder, { recursive: true });
    }

    const view = new DataView(zip.buffer);
    // First local header: the UTF-8 flag, stored, and the name as bytes.
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(6, true)).toBe(0x0800);
    expect(view.getUint16(8, true)).toBe(0);
    const length = view.getUint16(26, true);
    expect(new TextDecoder().decode(zip.subarray(30, 30 + length))).toBe(names[0]);
  });

  it("refuses clearly what would need ZIP64", () => {
    const fake = (size: number) => ({ name: "a.mp4", crc: 0, data: { size } as Blob });
    expect(() => zipBlob([fake(5_000_000_000)])).toThrow(ZipTooBigError);
    expect(() => zipBlob([fake(3_000_000_000), fake(3_000_000_000)])).toThrow(ZipTooBigError);
    expect(() => zipBlob(Array.from({ length: 65_535 }, () => fake(1)))).toThrow(ZipTooBigError);
  });
});
