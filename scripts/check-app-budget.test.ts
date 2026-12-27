import { describe, expect, it } from "vitest";
import { BUDGETS_KB, failuresOf, type RouteStats } from "./check-app-budget";

const stats: RouteStats[] = Object.keys(BUDGETS_KB).map((route) => ({
  route,
  firstLoadChunkPaths: [`${route}.js`],
}));

describe("app budget", () => {
  it("passes while every guarded page is under its limit", () => {
    const { failures, report } = failuresOf(stats, () => 100 * 1024);
    expect(failures).toEqual([]);
    expect(report).toHaveLength(Object.keys(BUDGETS_KB).length);
  });

  it("names the page that grew past its limit", () => {
    const { failures } = failuresOf(stats, (path) => (path === "/invitati.js" ? 301 : 100) * 1024);
    expect(failures).toEqual(["/invitati: first load 301.0 KB gzip (max 300)"]);
  });

  it("does not pass on a page it cannot find", () => {
    const { failures } = failuresOf(
      stats.filter((s) => s.route !== "/regali"),
      () => 1,
    );
    expect(failures).toEqual(["/regali: not in route-bundle-stats.json"]);
  });
});
