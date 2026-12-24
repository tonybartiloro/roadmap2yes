import { describe, expect, it } from "vitest";
import { rowColumns } from "./GuestRow";

// The columns follow the width of the list (container queries, design §3).
describe("rowColumns", () => {
  const all = [false, true].flatMap((g) =>
    [false, true].flatMap((t) => [false, true].map((p) => [g, t, p] as const)),
  );
  const template = (g: boolean, t: boolean, p: boolean, prefix: string) =>
    rowColumns(g, t, p)
      .split(" ")
      .find((c) => c.startsWith(prefix))!;
  const tracks = (c: string) => c.slice(c.indexOf("cols-[") + 6, -1).split("_");

  it.each(all)(
    "group %s, table %s, presence %s: initials, Nome, then only what fits",
    (g, t, p) => {
      expect(tracks(template(g, t, p, "grid-cols-"))).toEqual(["58px", "minmax(0,1fr)", "auto"]);
      expect(tracks(template(g, t, p, "@min-[480px]:"))).toHaveLength(2 + Number(t) + Number(p));
      const wide = tracks(template(g, t, p, "@min-[640px]:"));
      expect(wide).toHaveLength(4 + Number(g) + Number(t) + Number(p));
      expect(wide[0]).toBe("40px");
      expect(wide[1]).toContain("minmax(8rem,");
      // at 640 px: initials, 8rem of Nome, the fixed columns, gaps of 0.75rem and 40 px of padding fit
      const rem = wide.slice(2).map((w) => Number(/^(\d+(\.\d+)?)rem$/.exec(w)?.[1] ?? 0) * 16);
      expect(
        40 + 128 + rem.reduce((a, b) => a + b, 0) + 12 * (wide.length - 1) + 40,
      ).toBeLessThanOrEqual(640);
    },
  );
});
