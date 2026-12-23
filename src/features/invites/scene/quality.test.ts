import { describe, expect, it } from "vitest";
import { QUALITY_STEPS, createGovernor, stepsFor, type QualityGovernor } from "./quality";

/** Draws at `fps` for `seconds`; returns the verdicts that are not "keep", with the second they came at. */
function play(governor: QualityGovernor, fps: number, seconds: number, from = 0) {
  const verdicts: { verdict: string; at: number }[] = [];
  for (let i = 0; i <= fps * seconds; i++) {
    const verdict = governor.frame(from + (i * 1000) / fps);
    if (verdict !== "keep") verdicts.push({ verdict, at: i / fps });
  }
  return verdicts;
}

describe("quality steps", () => {
  it("goes 2, 1.5, 1, then without glow", () => {
    expect(QUALITY_STEPS.map((s) => [s.density, s.bloom])).toEqual([[2, true], [1.5, true], [1, true], [1, false]]);
    expect(stepsFor(3)).toEqual(QUALITY_STEPS);
  });
  it("keeps only the steps that change something on the screen", () => {
    expect(stepsFor(1)).toEqual([{ density: 1, bloom: true }, { density: 1, bloom: false }]);
    expect(stepsFor(1.5).map((s) => s.density)).toEqual([1.5, 1, 1]);
    expect(stepsFor(0)).toHaveLength(2);
  });
});

describe("createGovernor", () => {
  it("never moves at 60 fps, nor at a steady 30 (low power mode)", () => {
    expect(play(createGovernor(4), 60, 20)).toEqual([]);
    expect(play(createGovernor(4), 30, 20)).toEqual([]);
  });
  it("goes down one step at a time under 30 fps and stays at the last one above 20", () => {
    const governor = createGovernor(4);
    const verdicts = play(governor, 24, 20);
    expect(verdicts.map((v) => v.verdict)).toEqual(["lower", "lower", "lower"]);
    expect(verdicts[0]!.at).toBeGreaterThanOrEqual(1.4);
    expect(governor.step()).toBe(3);
  });
  it("gives up only at the last step, under 20 fps", () => {
    const verdicts = play(createGovernor(2), 12, 10);
    expect(verdicts.slice(0, 2).map((v) => v.verdict)).toEqual(["lower", "give-up"]);
  });
  it("does not take a hidden page for a slow device", () => {
    const governor = createGovernor(4);
    play(governor, 60, 3);
    expect(governor.frame(60_000)).toBe("keep");
    expect(play(governor, 60, 3, 60_016)).toEqual([]);
  });
  it("gives up when every frame takes more than a second", () => {
    expect(play(createGovernor(4), 0.5, 10).at(0)?.verdict).toBe("give-up");
  });
  it("does not measure the first half second after a reset", () => {
    const governor = createGovernor(4);
    play(governor, 60, 2);
    governor.reset();
    expect(play(governor, 10, 0.4, 5000)).toEqual([]);
    expect(play(governor, 60, 3, 5500)).toEqual([]);
  });
});
