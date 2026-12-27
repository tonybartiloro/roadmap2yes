/**
 * For tests only: opens a file of `writePdf` again, by its cross reference table, and gives back what it holds in
 * millimetres. It fails on a wrong offset or length, as a PDF reader would.
 */
import { A4, type PdfBox, type PdfRect } from "./index";

const MM = 25.4 / 72;
const mm = (points: string) => Number((Number(points) * MM).toFixed(3));

export function readPdf(file: Uint8Array) {
  // one character for each byte: offsets in the text are offsets in the file
  const text = Array.from(file, (byte) => String.fromCharCode(byte)).join("");
  const need = (match: RegExpExecArray | null, what: string) => {
    if (!match) throw new Error(`pdf: no ${what}`);
    return match;
  };
  const start = Number(need(/startxref\n(\d+)\n%%EOF\n$/.exec(text), "startxref")[1]);
  if (!text.startsWith("xref\n", start)) throw new Error("pdf: wrong startxref");
  const count = Number(need(/^xref\n0 (\d+)\n/.exec(text.slice(start)), "xref")[1]);
  const offsets = [...text.slice(start).matchAll(/(\d{10}) 00000 n \n/g)].map((m) => Number(m[1]));
  if (offsets.length !== count - 1) throw new Error("pdf: wrong count");

  const objects = offsets.map((offset, i) => {
    const head = `${i + 1} 0 obj\n`;
    if (!text.startsWith(head, offset)) throw new Error(`pdf: wrong offset of object ${i + 1}`);
    const from = offset + head.length;
    const dictionaryEnd = text.indexOf(">>\n", from) + 2;
    const dictionary = text.slice(from, dictionaryEnd);
    const length = /\/Length (\d+)/.exec(dictionary)?.[1];
    if (length === undefined) return { dictionary, stream: null };
    const data = dictionaryEnd + "\nstream\n".length;
    if (!text.startsWith("\nendstream\nendobj\n", data + Number(length))) {
      throw new Error(`pdf: wrong length of object ${i + 1}`);
    }
    return { dictionary, stream: file.slice(data, data + Number(length)) };
  });
  const find = (part: string) => {
    const found = objects.find((object) => object.dictionary.includes(part));
    if (!found) throw new Error(`pdf: no ${part}`);
    return found;
  };

  const mediaBox = need(/\/MediaBox \[([^\]]+)\]/.exec(find("/Type /Page ").dictionary), "box")[1]!
    .split(" ")
    .map(Number);
  const picture = find("/Subtype /Image");
  const content = String.fromCharCode(...objects.find((o) => o.stream && o !== picture)!.stream!);

  const top = (y: string, height: string) =>
    // `|| 0`: never "-0"
    Number((A4.height - Number(y) * MM - Number(height) * MM).toFixed(3)) || 0;
  const places: PdfBox[] = [];
  const rects: PdfRect[] = [];
  let color = "#000000";
  for (const row of content.split("\n")) {
    const at = row.split(" ");
    if (row.endsWith(" /I Do Q")) {
      places.push({ x: mm(at[5]!), y: top(at[6]!, at[4]!), width: mm(at[1]!), height: mm(at[4]!) });
    } else if (row.endsWith(" rg")) {
      color = `#${at
        .slice(0, 3)
        .map((v) =>
          Math.round(Number(v) * 255)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")}`;
    } else if (row.endsWith(" re")) {
      rects.push({
        x: mm(at[0]!),
        y: top(at[1]!, at[3]!),
        width: mm(at[2]!),
        height: mm(at[3]!),
        color,
      });
    }
  }

  const info = find("/Title").dictionary;
  const hex = need(/\/Title <FEFF([0-9a-f]*)>/.exec(info), "title")[1]!;
  // every page, by the order of the tree: its picture and what it draws
  const kids = need(
    /\/Kids \[([^\]]*)\] \/Count (\d+)/.exec(find("/Type /Pages").dictionary),
    "kids",
  );
  const pages = [...kids[1]!.matchAll(/(\d+) 0 R/g)].map((kid) => {
    const page = objects[Number(kid[1]) - 1]!.dictionary;
    const at = (pattern: RegExp) => objects[Number(need(pattern.exec(page), "reference")[1]) - 1]!;
    return {
      jpeg: at(/\/I (\d+) 0 R/).stream!,
      content: String.fromCharCode(...at(/\/Contents (\d+) 0 R/).stream!),
    };
  });
  if (pages.length !== Number(kids[2])) throw new Error("pdf: wrong page count");

  return {
    pages,
    mediaBox,
    image: {
      jpeg: picture.stream!,
      width: Number(need(/\/Width (\d+)/.exec(picture.dictionary), "width")[1]),
      height: Number(need(/\/Height (\d+)/.exec(picture.dictionary), "height")[1]),
    },
    places,
    rects,
    content,
    /** The names of the entries of the document information. */
    info: [...info.matchAll(/\/(\w+) </g)].map((m) => m[1]!),
    title: String.fromCharCode(...(hex.match(/.{4}/g) ?? []).map((code) => parseInt(code, 16))),
  };
}
