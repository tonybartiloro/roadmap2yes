import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encodeQr, errorCorrection, formatBits, versionBits } from "./index";

const rows = (text: string) =>
  encodeQr(text).modules.map((row) => row.map((v) => (v ? "#" : ".")).join(""));

describe("published vectors", () => {
  it("Reed-Solomon: the worked example 'HELLO WORLD', version 1-M", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(errorCorrection(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it("format and version information, as in the tables of the standard", () => {
    expect(formatBits(0).toString(2).padStart(15, "0")).toBe("011010101011111");
    expect(formatBits(7).toString(2).padStart(15, "0")).toBe("010101111101101");
    expect(versionBits(7).toString(2).padStart(18, "0")).toBe("000111110010010100");
    expect(versionBits(40).toString(2).padStart(18, "0")).toBe("101000110001101001");
  });
});

describe("the code", () => {
  it("takes the smallest version that holds the text, at level Q", () => {
    // Capacities of byte mode at level Q: 11 bytes in version 1, 1663 in version 40.
    expect(encodeQr("a".repeat(11)).version).toBe(1);
    expect(encodeQr("a".repeat(12)).version).toBe(2);
    expect(encodeQr("a".repeat(1663)).version).toBe(40);
    expect(() => encodeQr("a".repeat(1664))).toThrow("qr_too_long");
  });

  it("has the three finders, the timing lines and the dark module", () => {
    const code = rows("https://sito.example.test/foto/abc");
    const size = code.length;
    const finder = ["#######", "#.....#", "#.###.#", "#.###.#", "#.###.#", "#.....#", "#######"];
    finder.forEach((line, y) => {
      expect(code[y]!.slice(0, 8)).toBe(`${line}.`);
      expect(code[y]!.slice(size - 8)).toBe(`.${line}`);
      expect(code[size - 7 + y]!.slice(0, 8)).toBe(`${line}.`);
    });
    expect(code[6]!.slice(8, size - 8)).toMatch(/^#(\.#)+$/);
    expect(code[size - 8]![8]).toBe("#");
  });

  /*
   * The whole drawing of one address, so that a change cannot pass unnoticed. It was read back with the macOS
   * detector (CoreImage) when it was written, as were codes of versions 1 to 40.
   */
  it("stays the drawing that was read back", () => {
    const digest = createHash("sha256")
      .update(
        rows("https://sito.example.test/foto/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG").join(
          "\n",
        ),
      )
      .digest("hex")
      .slice(0, 16);
    expect(digest).toMatchInlineSnapshot(`"968a4311677e2372"`);
  });
});
