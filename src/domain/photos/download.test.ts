import { describe, expect, it } from "vitest";
import {
  cutParts,
  downloadOrder,
  missingCsv,
  partFileName,
  partKey,
  resumePlan,
  ZIP_PART_BYTES,
  type DownloadFile,
} from "./download";
import { fileName } from "./names";

const file = (number: number, bytes: number, name = "Anna", mime = "image/jpeg"): DownloadFile => ({
  id: `f${number}`,
  number,
  bytes,
  name: fileName({ at: new Date("2027-06-12T16:40:00Z"), name, n: number, mime }),
});

const numbers = (parts: DownloadFile[][]) => parts.map((part) => part.map((f) => f.number));

describe("zip parts (AC14)", () => {
  it("are of 500 MB", () => {
    expect(ZIP_PART_BYTES).toBe(500_000_000);
  });

  it("puts in one part what fits exactly, and cuts one byte over", () => {
    const half = ZIP_PART_BYTES / 2;
    expect(numbers(cutParts([file(1, half), file(2, half - 1)]))).toEqual([[1, 2]]);
    expect(numbers(cutParts([file(1, half), file(2, half)]))).toEqual([[1, 2]]);
    expect(numbers(cutParts([file(1, half), file(2, half + 1)]))).toEqual([[1], [2]]);
  });

  it("keeps a file of 500 MB or more alone, in order of number", () => {
    const parts = cutParts([file(3, 1), file(2, ZIP_PART_BYTES), file(1, 1)]);
    expect(numbers(parts)).toEqual([[1], [2], [3]]);
    expect(numbers(cutParts([file(1, ZIP_PART_BYTES + 5)]))).toEqual([[1]]);
    expect(cutParts([])).toEqual([]);
  });

  it("loses the tick of a part after a new or a deleted file", () => {
    const before = [file(1, 10), file(2, 20), file(3, 30)];
    const key = partKey(before);
    expect(partKey([...before])).toBe(key);
    expect(partKey([...before, file(4, 1)])).not.toBe(key);
    expect(partKey([before[0]!, before[2]!])).not.toBe(key);
  });

  it("names the parts", () => {
    expect(partFileName(2, 7)).toBe("foto-e-video-parte-3-di-7.zip");
  });
});

describe("resume (AC14)", () => {
  const files = [file(12, 100, "Zoë"), file(2, 50), file(3, 70)];

  it("takes as done our file with the right size, even with a corrected name", () => {
    const folder = [
      { name: file(12, 100, "Zoe Rossi").name, bytes: 100 },
      { name: file(2, 50).name.normalize("NFD"), bytes: 50 },
    ];
    const plan = resumePlan(files, folder);
    expect(plan.done.map((f) => f.number)).toEqual([2, 12]);
    expect(plan.todo.map((f) => f.number)).toEqual([3]);
  });

  it("does not take a short file, a foreign one, or another extension", () => {
    const plan = resumePlan(files, [
      { name: file(3, 70).name, bytes: 69 },
      { name: "IMG_0012.jpg", bytes: 100 },
      { name: file(2, 50).name + ".parziale", bytes: 50 },
      { name: file(2, 50, "Anna", "image/png").name, bytes: 50 },
    ]);
    expect(plan.done).toEqual([]);
    expect(plan.todo.map((f) => f.number)).toEqual([2, 3, 12]);
  });

  it("orders by number", () => {
    expect(downloadOrder(files).map((f) => f.number)).toEqual([2, 3, 12]);
  });
});

describe("list of the missing files (AC14)", () => {
  it("is UTF-8 with BOM, one quoted line each", () => {
    const csv = missingCsv([{ name: "Zoë.jpg", bytes: 2_000_000, reason: 'Non c\'è "più"' }]);
    expect([...new TextEncoder().encode(csv).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv.slice(1)).toBe(
      '"nome";"dimensione";"motivo"\r\n"Zoë.jpg";"2 MB";"Non c\'è ""più"""\r\n',
    );
  });

  it("never lets a cell be a formula", () => {
    for (const bad of ["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "  =1", "\rx"]) {
      expect(missingCsv([{ name: bad, bytes: 1, reason: "x" }])).toContain(`"'${bad}"`);
    }
  });
});
