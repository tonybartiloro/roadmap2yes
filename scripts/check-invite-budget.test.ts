import { describe, expect, it } from "vitest";
import {
  INVITE_MARKER,
  MAX_INVITE_BYTES,
  inviteFailures,
  latinFacesOf,
  splitFaces,
} from "./check-font-budget";
import {
  GUARDED_ROUTES,
  MAX_FIRST_LOAD_BYTES,
  MAX_GZIP_BYTES,
  animationChunks,
  failuresOf,
  type BuildFacts,
  type Chunk,
} from "./check-invite-budget";

const chunk = (text: string, gzip = 1000): Chunk => ({ text, gzipBytes: () => gzip });

/** player (first load) -> [stage, three]; stage -> scene. `app` is the rest of the first load. */
function facts(over: Partial<BuildFacts> = {}, gzip = 1000): BuildFacts {
  const chunks = new Map<string, Chunk>([
    ["player.js", chunk('e.l("static/chunks/stage.js");e.l("static/chunks/three.js")')],
    ["three.js", chunk("class WebGLRenderer{}", gzip)],
    ["stage.js", chunk('UnrealBloomPass;import("static/chunks/scene.js")', gzip)],
    ["scene.js", chunk("scene", gzip)],
    ["app.js", chunk("app")],
  ]);
  const first = [".next/static/chunks/app.js", ".next/static/chunks/player.js"];
  return {
    chunks,
    stats: GUARDED_ROUTES.map((route) => ({ route, firstLoadChunkPaths: first })),
    fontManifest: {
      "[project]/src/app/(public)/rsvp/[token]/page": [],
      "[project]/src/app/(public)/invito/[token]/page": [],
      "[project]/src/app/(app)/invitati/page": ["static/media/theme.woff2"],
    },
    inviteFonts: ["invite.woff2"],
    ...over,
  };
}

describe("check-invite-budget", () => {
  it("finds three.js, the engine and the scenes, not the loader", () => {
    const found = animationChunks(facts().chunks);
    expect(found).toEqual({ names: new Set(["three.js", "stage.js", "scene.js"]) });
  });

  it("passes on a build that keeps the animation lazy and small", () => {
    expect(failuresOf(facts()).failures).toEqual([]);
  });

  it("fails over 180 KB gzip", () => {
    const { failures } = failuresOf(facts({}, MAX_GZIP_BYTES));
    expect(failures.join()).toContain("gzip (max 180)");
  });

  it("fails when the first load of the guest's page is over 206 KB gzip", () => {
    const base = facts();
    const rest = base.chunks.get("player.js")!.gzipBytes();
    base.chunks.set("app.js", chunk("app", MAX_FIRST_LOAD_BYTES - rest));
    expect(failuresOf(base).failures).toEqual([]);
    base.chunks.set("app.js", chunk("app", MAX_FIRST_LOAD_BYTES - rest + 1));
    expect(failuresOf(base).failures).toEqual([
      "/rsvp/[token]: first load is 206.0 KB gzip (max 206)",
    ]);
  });

  it("counts what a guest downloads, not the video of the couple's pages", () => {
    const base = facts();
    base.chunks.set(
      "sheet.js",
      chunk(
        'e.l("static/chunks/stage.js");e.l("static/chunks/three.js");e.l("static/chunks/video.js")',
      ),
    );
    base.chunks.set("video.js", chunk("muxer", MAX_GZIP_BYTES));
    expect(failuresOf(base).failures).toEqual([]);
    // with the loader gone from the guest's page the count would be of nothing
    const stats = base.stats.map((s) => ({
      ...s,
      firstLoadChunkPaths: [".next/static/chunks/app.js"],
    }));
    expect(failuresOf({ ...base, stats }).failures).toEqual([
      "/rsvp/[token]: no chunk loads the three.js chunk: the lazy import is gone",
    ]);
  });

  it("fails when the engine is in the first load of a guarded page", () => {
    const base = facts();
    const stats = base.stats.map((s) =>
      s.route === "/invitati"
        ? { ...s, firstLoadChunkPaths: [...s.firstLoadChunkPaths, ".next/static/chunks/stage.js"] }
        : s,
    );
    expect(failuresOf({ ...base, stats }).failures).toEqual([
      "/invitati: first load has animation chunk stage.js",
    ]);
  });

  it("fails when three.js code is in a chunk of the first load, even renamed", () => {
    const base = facts();
    base.chunks.set("app.js", chunk("new WebGLRenderer()"));
    expect(failuresOf(base).failures.length).toBe(3);
  });

  it("fails when a page preloads an invitation font", () => {
    const base = facts();
    base.fontManifest["[project]/src/app/(public)/rsvp/[token]/page"] = [
      "static/media/invite.woff2",
    ];
    expect(failuresOf(base).failures).toEqual([
      "/rsvp/[token]: preloads the invitation font invite.woff2",
    ]);
  });

  it("fails, and does not pass empty, when the graph or a route is missing", () => {
    expect(failuresOf(facts({ chunks: new Map([["a.js", chunk("a")]]) })).failures[0]).toContain(
      "three.js",
    );
    expect(failuresOf(facts({ stats: [] })).failures.length).toBe(GUARDED_ROUTES.length);
    expect(failuresOf(facts({ inviteFonts: [] })).failures).toEqual([
      "no font of the invitation found in the build",
    ]);
  });
});

describe("check-font-budget faces", () => {
  const face = (family: string, file: string, range = "U+??,U+131") =>
    `@font-face{font-family:${family};src:url(../media/${file})format("woff2");unicode-range:${range}}`;

  it("keeps only the latin face", () => {
    const css = face("Lato", "a.woff2") + face("Lato", "b.woff2", "U+100-2BA");
    expect(latinFacesOf(css, "/x/chunks").map((f) => f.file)).toEqual(["/x/media/a.woff2"]);
  });

  it("charges the invitation's faces to the invitation, not to the theme with the same family", () => {
    const theme = face("Cormorant Garamond", "theme.woff2");
    const invite = face("Cormorant Garamond", "invite.woff2") + `.v{${INVITE_MARKER}garamond:x}`;
    const split = splitFaces([
      { dir: "/x/chunks", css: theme },
      { dir: "/x/chunks", css: invite },
    ]);
    expect(split.themes.map((f) => f.file)).toEqual(["/x/media/theme.woff2"]);
    expect(split.invite.map((f) => f.file)).toEqual(["/x/media/invite.woff2"]);
  });

  it("fails the invitation over 130 KB or without faces", () => {
    const faces = [{ family: "Italiana", file: "/x/i.woff2" }];
    expect(inviteFailures(faces, () => MAX_INVITE_BYTES)).toEqual([]);
    expect(inviteFailures(faces, () => MAX_INVITE_BYTES + 1)[0]).toContain("max 130.0");
    expect(inviteFailures([], () => 0)).toEqual(["invitation: no latin face in the build"]);
  });
});
