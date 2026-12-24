import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => {
  const font = () => ({ style: { fontFamily: "serif" }, variable: "font" });
  return { Cormorant_Garamond: font, Italiana: font };
});

import { sendTestEmail } from "./client";

const input = { ticket: "t", to: "jolanda@example.test", gif: new File(["x"], "invito.gif") };
const answering = (status: number, json: () => Promise<unknown>) =>
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status, json }));

afterEach(() => vi.unstubAllGlobals());

describe("sendTestEmail", () => {
  it("reads the answer at any status", async () => {
    answering(429, async () => ({ kind: "refused", why: "limit" }));
    expect(await sendTestEmail(input)).toEqual({ kind: "refused", why: "limit" });
  });

  it("does not know whether it left without a readable answer", async () => {
    answering(500, async () => Promise.reject(new Error("html")));
    expect(await sendTestEmail(input)).toEqual({ kind: "uncertain" });
  });

  it("takes a bare 401 as the session being over", async () => {
    answering(401, async () => Promise.reject(new Error("no body")));
    expect(await sendTestEmail(input)).toEqual({ kind: "refused", why: "session" });
  });

  it("knows it did not leave when the platform refuses its size", async () => {
    answering(413, async () => Promise.reject(new Error("html")));
    expect(await sendTestEmail(input)).toEqual({ kind: "refused", why: "too_big" });
  });
});
