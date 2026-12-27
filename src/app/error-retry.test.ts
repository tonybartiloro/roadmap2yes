import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * "Riprova" must read the data again. Next passes both `retry` (reads and draws again) and `reset`
 * (only draws again what already failed): an error page that uses `reset` looks broken.
 */
describe("error pages", () => {
  const files = globSync("src/app/**/{error,global-error}.tsx");

  it("are found", () => expect(files.length).toBeGreaterThan(15));

  it.each(files)("%s reads again on Riprova", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).toMatch(/\bretry\b/);
    expect(source).not.toMatch(/\breset\b(?!`)/);
  });
});
