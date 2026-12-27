import { describe, expect, it } from "vitest";
import { MIN_TEXT_CONTRAST, allCombinations, contrastRatio } from "@/domain/invites";
import { initialState, layerReducer, waitOf, type LayerEvent, type LayerState } from "./state";
import { PANEL, cardTones, loadingInk, mix, sheetOf } from "./tones";

const run = (state: LayerState, ...events: LayerEvent[]) => events.reduce(layerReducer, state);
const arrived = initialState("invite");
const loading = run(arrived, { type: "start", motion: "yes" });

describe("what the guest sees", () => {
  it("opens on the envelope, or on the page as today", () => {
    expect(arrived).toMatchObject({ shown: true, phase: "closed", engine: "off", pending: true });
    expect(initialState("page").shown).toBe(false);
  });
  it("plays when the engine is ready, before or after the tap", () => {
    const before = run(loading, { type: "ready" }, { type: "open" });
    const after = run(loading, { type: "open" }, { type: "ready" });
    expect(run(loading, { type: "open" }).phase).toBe("waiting");
    expect(before.phase).toBe("opening");
    expect(after).toEqual(before);
    expect(run(after, { type: "readable" }).phase).toBe("open");
  });
  it("reduced motion: the still card at once, no engine", () => {
    expect(run(arrived, { type: "start", motion: "reduced" })).toMatchObject({ phase: "still", engine: "off" });
  });
  it("Save-Data: the envelope stays, the tap shows the still card", () => {
    const state = run(arrived, { type: "start", motion: "no" });
    expect(state).toMatchObject({ phase: "closed", engine: "off" });
    expect(run(state, { type: "open" }).phase).toBe("still");
  });
  it("a failure while closed waits for the tap; later it becomes the still card", () => {
    expect(run(loading, { type: "failed" }).phase).toBe("closed");
    expect(run(loading, { type: "failed" }, { type: "open" }).phase).toBe("still");
    const opening = run(loading, { type: "ready" }, { type: "open" });
    expect(run(opening, { type: "failed" })).toMatchObject({ phase: "still", engine: "off" });
    expect(run(opening, { type: "readable" }, { type: "failed" }).phase).toBe("still");
    // the engine that arrives after the 5 seconds changes nothing
    expect(run(loading, { type: "open" }, { type: "failed" }, { type: "ready" }).phase).toBe("still");
  });
  it("the other invitation plays with the engine, stands still without it", () => {
    const open = run(loading, { type: "ready" }, { type: "open" }, { type: "readable" }, { type: "switch", to: 1 });
    expect(open).toMatchObject({ current: 1, phase: "waiting", engine: "loading" });
    const still = run(arrived, { type: "open" }, { type: "switch", to: 1 });
    expect(still).toMatchObject({ current: 1, phase: "still" });
  });
  it("Rivedi plays it again without a tap, or shows the card; closed, nothing else happens", () => {
    const closed = run(loading, { type: "close" });
    expect(closed).toMatchObject({ shown: false, engine: "off" });
    expect(run(closed, { type: "ready" }, { type: "open" })).toBe(closed);
    const again = run(closed, { type: "review", motion: "yes" });
    expect(again).toEqual({ shown: true, review: true, current: 0, phase: "waiting", auto: true, engine: "loading", pending: false, flat: false, built: false, leaving: false });
    expect(run(again, { type: "ready" }).phase).toBe("opening");
    expect(run(again, { type: "failed" }).phase).toBe("still");
    for (const motion of ["no", "reduced"] as const)
      expect(run(closed, { type: "review", motion })).toMatchObject({ phase: "still", engine: "off" });
  });
});

describe("the loading", () => {
  it("is there from the server's HTML until the scene is ready, fading before it", () => {
    expect(waitOf(arrived)).toBe("loading");
    expect(waitOf(loading)).toBe("loading");
    const built = run(loading, { type: "built" });
    expect(built).toMatchObject({ built: true, engine: "loading", phase: "closed" });
    expect(waitOf(built)).toBe("loading");
    expect(waitOf(run(built, { type: "leaving" }))).toBe("leaving");
    expect(waitOf(run(built, { type: "leaving" }, { type: "ready" }))).toBeNull();
    // nothing fades before the scene is drawn
    expect(run(loading, { type: "leaving" })).toBe(loading);
    expect(waitOf(initialState("page"))).toBeNull();
  });
  it("gives way to the flat envelope for good: data saving, no engine, already on screen", () => {
    expect(waitOf(run(arrived, { type: "start", motion: "no" }))).toBeNull();
    expect(waitOf(run(loading, { type: "failed" }))).toBeNull();
    const tapped = run(arrived, { type: "start", motion: "yes", flat: true }, { type: "open" });
    expect(tapped).toMatchObject({ phase: "waiting", engine: "loading" });
    expect(waitOf(tapped)).toBeNull();
    expect(waitOf(run(arrived, { type: "start", motion: "reduced" }))).toBeNull();
  });
  it("comes back for Rivedi and for the other invitation", () => {
    const failedThenAgain = run(loading, { type: "close" }, { type: "review", motion: "yes" });
    expect(waitOf(failedThenAgain)).toBe("loading");
    const other = run(loading, { type: "ready" }, { type: "switch", to: 1 });
    expect(waitOf(other)).toBe("loading");
  });
  it.each(allCombinations().map((c) => [`${c.style.name} ${c.def.name}`, c] as const))(
    "%s: its line is readable on the background of the style",
    (_name, { style, def }) => {
      const { ground, dawn, dusk } = cardTones(style.id, def.colors);
      const ink = loadingInk(style.id, def.colors);
      for (const under of [ground, dawn, dusk])
        expect(contrastRatio(ink, under)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );
});

describe("tones", () => {
  it("mixes", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#123456", "#ffffff", 0)).toBe("#123456");
  });
  it.each(allCombinations().map((c) => [`${c.style.name} ${c.def.name}`, c] as const))(
    "%s: the texts are readable on every shade that lies under them",
    (_name, { style, def }) => {
      const { lift, sheet, ground, dawn, dusk } = cardTones(style.id, def.colors);
      const { bg } = def.colors;
      // the sheet of glass over each light that can be behind it, and over a dimmed one (the blur of a shadow)
      const glass = [ground, dawn, dusk, mix(ground, "#000000", 0.2)].flatMap((behind) => [
        mix(behind, lift, sheetOf(style.id).top),
        mix(behind, sheet, sheetOf(style.id).low),
        mix(behind, bg, PANEL),
      ]);
      for (const under of [bg, lift, ...glass])
        for (const ink of [def.colors.ink, def.colors.accent])
          expect(contrastRatio(ink, under)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );
});
