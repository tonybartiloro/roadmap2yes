import { expect, it } from "vitest";
import { makeInviteGif } from "../../../../tests/support/invite-gif";
import { GIF_BANDS, GIF_FRAMES } from "../files/gif";
import { MAX_EMAIL_GIF_BYTES } from "./answer";
import { isInviteGif } from "./gif-check";

// The other cases of `isInviteGif` are in `request.test.ts`.
it("no more pictures than our animation could need, however small the file (SEC4-5)", () => {
  expect(isInviteGif(makeInviteGif({ frames: GIF_FRAMES + GIF_BANDS }))).toBe(true);
  expect(isInviteGif(makeInviteGif({ frames: 90 }))).toBe(true);
  const bomb = makeInviteGif({ frames: 91 });
  expect(bomb.length).toBeLessThan(MAX_EMAIL_GIF_BYTES);
  expect(isInviteGif(bomb)).toBe(false);
});
