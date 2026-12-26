import { describe, expect, it } from "vitest";
import { writePdf } from "./index";
import { readPdf } from "./reader";

const jpeg = new Uint8Array([0xff, 0xd8, 0x00, 0x0a, 0xff, 0xd9]);

const make = () =>
  writePdf({
    title: "Cartoncino (prova) è",
    image: { jpeg, width: 4, height: 2 },
    places: [{ x: 0, y: 0, width: 105, height: 148.5 }],
    rects: [
      { x: 10, y: 20, width: 5, height: 5, color: "#ffffff" },
      { x: 11, y: 21, width: 1, height: 1, color: "#000000" },
      { x: 13, y: 21, width: 1, height: 1, color: "#000000" },
    ],
  });

describe("writePdf", () => {
  it("writes an A4 page to the hundredth of a point", () => {
    expect(readPdf(make()).mediaBox).toEqual([0, 0, 595.2756, 841.8898]);
  });

  it("keeps the picture byte for byte and places it from the top left", () => {
    const pdf = readPdf(make());
    expect(pdf.image).toEqual({ jpeg, width: 4, height: 2 });
    expect(pdf.places).toEqual([{ x: 0, y: 0, width: 105, height: 148.5 }]);
  });

  it("draws the rectangles after the picture, neighbours of a colour in one path", () => {
    const pdf = readPdf(make());
    expect(pdf.rects).toEqual([
      { x: 10, y: 20, width: 5, height: 5, color: "#ffffff" },
      { x: 11, y: 21, width: 1, height: 1, color: "#000000" },
      { x: 13, y: 21, width: 1, height: 1, color: "#000000" },
    ]);
    expect(pdf.content.indexOf(" Do")).toBeLessThan(pdf.content.indexOf(" re"));
    expect(pdf.content.match(/^f$/gm)).toHaveLength(2);
  });

  it("says its title and nothing else about who made it", () => {
    const pdf = readPdf(make());
    expect(pdf.info).toEqual(["Title"]);
    expect(pdf.title).toBe("Cartoncino (prova) è");
  });
});
