import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ADR-0017: the eighth and ninth scopes of the secret key call RPCs only, with literal names, and touch no table.
 * ESLint cannot look inside a file, so the source is checked (as for the email service).
 */
const root = new URL("../../", import.meta.url).pathname;
const read = (path: string) =>
  readFileSync(join(root, path), "utf8")
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join("\n");

const SCOPES: Record<string, string[]> = {
  "src/features/photos/public-rpc.ts": [
    "photo_gate",
    "photo_page",
    "photo_hit",
    "photo_service_trouble",
    "photo_guest_take",
    "photo_identify",
    "photo_identify_guest",
    "photo_upload_start",
    "photo_upload_opened",
    "photo_upload_read",
    "photo_upload_seen",
    "photo_upload_moved",
    "photo_upload_finished",
    "photo_upload_previews",
    "photo_delete_own",
    "photo_file_read",
    "photo_deleted",
    "photo_sweep",
    "photo_traffic_take",
    "photo_gallery",
    "photo_gallery_take",
    "photo_gallery_give_back",
    "photo_play",
    "photo_report",
    "photo_tidy",
    "photo_card",
  ],
  "src/features/photos/service-store.ts": [
    "photo_service_read",
    "photo_service_save",
    "photo_service_report",
    "photo_service_space",
  ],
};

describe.each(Object.entries(SCOPES))("%s stays inside its scope", (path, expected) => {
  const code = read(path);

  it("calls only these RPCs", () => {
    const rpcs = [...code.matchAll(/\.rpc\(\s*"([^"]+)"/g)].map((m) => m[1]);
    expect(rpcs).toEqual(expected);
    expect(code.match(/\.rpc\(/g)).toHaveLength(expected.length);
  });

  it("reads no table and no account", () => {
    for (const call of [".insert(", ".update(", ".upsert(", ".delete(", ".select(", ".auth."]) {
      expect(code).not.toContain(call);
    }
    expect(code).not.toMatch(/\.from\(\s*["'`]/);
  });
});

describe("logs of the guest photos", () => {
  const dirs = ["src/features/photos", "src/app/(public)/foto/dati"];
  const files = dirs.flatMap((dir) =>
    (readdirSync(join(root, dir), { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => join(dir, f)),
  );

  it("say a fixed word or one of our codes, nothing of a request", () => {
    const logged = files.flatMap((f) => read(f).match(/console\.\w+\(.*\)/g) ?? []);
    expect(logged.sort()).toEqual([
      "console.error(`foto: ${where} failed`)",
      "console.warn(`foto: ${code}`)",
    ]);
  });
});
