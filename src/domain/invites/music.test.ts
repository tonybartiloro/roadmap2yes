import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MUSIC,
  buildInviteContent,
  isMusicId,
  musicName,
  musicUrl,
  sampleInput,
  saveTheDateContent,
} from "./index";

describe("music", () => {
  it("every track has its file, and there is no file without a track", () => {
    for (const { id } of MUSIC) expect(existsSync(`public${musicUrl(id)}`)).toBe(true);
    expect(readdirSync("public/musica").toSorted()).toEqual(
      MUSIC.map((m) => `${m.id}.m4a`).toSorted(),
    );
  });

  it("the database accepts the same ids, for the three uses", () => {
    const sql = readFileSync("supabase/migrations/20270104100000_invite_music.sql", "utf8");
    const ids = `(${MUSIC.map((m) => `'${m.id}'`).join(", ")})`;
    expect(sql.split(ids)).toHaveLength(4);
    expect(sql).toContain(`(${MUSIC.map((m) => `'"${m.id}"'`).join(", ")})`);
  });

  it("two marches are told apart by their name", () => {
    expect(new Set(MUSIC.map((m) => musicName(m.id))).size).toBe(MUSIC.length);
    expect(musicName(null)).toBe("Nessuna musica");
  });

  it("the content has the key only when there is a track that exists", () => {
    const of = (music?: string | null) => buildInviteContent({ ...sampleInput("wedding"), music });
    expect(of("wagner")?.music).toBe("wagner");
    for (const none of [undefined, null, "", "ave-maria"])
      expect(of(none)).not.toHaveProperty("music");
    expect(isMusicId("canone")).toBe(true);
  });

  it("the save the date takes its own", () => {
    const card = {
      event: "wedding",
      style: "fedi",
      palette: 1,
      couple: ["Jolanda", "Tito"],
      town: null,
      date: "2027-06-12",
      phrase: "Segnatevi la data",
    } as const;
    expect(saveTheDateContent({ ...card, music: "promessa" })?.music).toBe("promessa");
    expect(saveTheDateContent(card)).not.toHaveProperty("music");
  });
});
