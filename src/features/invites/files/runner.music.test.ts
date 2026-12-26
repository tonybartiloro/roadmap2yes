// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";

const spies = vi.hoisted(() => ({ makeVideo: vi.fn(), loadMusic: vi.fn() }));
vi.mock("./video", () => ({ makeVideo: spies.makeVideo }));
vi.mock("./music", () => ({ loadMusic: spies.loadMusic }));

import { createVideoRunner } from "./runner";

/** The runner as the app uses it: who loads the music is the runner, and the video gets it ready. */
it("the track of the invitation reaches the video; without one nothing is asked for", async () => {
  const packets = { packets: [], each: 1 };
  spies.loadMusic.mockResolvedValue(packets);
  spies.makeVideo.mockImplementation(async () => new File(["x"], "invito.mp4"));
  const runner = createVideoRunner({
    fonts: { garamond: "serif", italiana: "serif" },
    format: async () => ({ codec: "avc1.640028", width: 1080, height: 1350 }),
  });
  const silent = sampleContent("wedding");
  runner.open(silent);
  await vi.waitFor(() => expect(runner.state().phase).toBe("ready"));
  expect(spies.loadMusic).not.toHaveBeenCalled();
  expect(spies.makeVideo.mock.lastCall![1]).toMatchObject({ music: null });
  runner.open({ ...silent, music: "canone" });
  await vi.waitFor(() => expect(spies.makeVideo).toHaveBeenCalledTimes(2));
  expect(spies.loadMusic).toHaveBeenCalledWith("canone", expect.any(AbortSignal));
  expect(spies.makeVideo.mock.lastCall![1].music).toBe(packets);
  runner.dispose();
});
