// @vitest-environment node
import { describe, expect, it } from "vitest";
import { deviceKind, possibility, type Browser } from "./device";
import { alertPayload, alertText } from "./texts";

describe("what the lock screen says", () => {
  it("is discreet without names", () => {
    expect(alertText({ invites: 1, yes: 2, no: 1 })).toBe("È arrivata una risposta");
    expect(alertText({ invites: 3, yes: 6, no: 1, who: null })).toBe("3 risposte nuove");
  });

  it("with names: the latest invitation, how many others, yes and no", () => {
    expect(alertText({ invites: 1, yes: 2, no: 1, who: "Famiglia Rossi" })).toBe(
      "Famiglia Rossi: 2 sì, 1 no",
    );
    expect(alertText({ invites: 3, yes: 6, no: 1, who: "Famiglia Rossi" })).toBe(
      "Famiglia Rossi e altri 2: 6 sì, 1 no",
    );
    expect(alertText({ invites: 2, yes: 0, no: 2, who: "Nina Sola" })).toBe(
      "Nina Sola e un altro: 2 no",
    );
    expect(alertText({ invites: 1, yes: 1, no: 0, who: "x".repeat(200) }).length).toBeLessThan(80);
  });

  it("travels in the shape of a declarative web push", () => {
    expect(
      JSON.parse(alertPayload("2 risposte nuove", "/invitati", "https://n.example.test")),
    ).toEqual({
      web_push: 8030,
      notification: {
        title: "2 risposte nuove",
        lang: "it",
        navigate: "https://n.example.test/invitati",
        tag: "r2y-risposte",
      },
    });
  });
});

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) Version/18.4 Safari/604.1";
const base: Browser = {
  userAgent: IPHONE,
  platform: "iPhone",
  touchPoints: 5,
  standalone: true,
  canPush: true,
  permission: "default",
};

describe("which device, and whether it can have alerts", () => {
  it.each([
    [{}, "available"],
    [{ standalone: false, canPush: false }, "install"],
    [{ userAgent: IPHONE.replaceAll("18_4", "16_3") }, "old"],
    [{ userAgent: IPHONE.replaceAll("18_4", "16_4"), standalone: false }, "install"],
    [{ permission: "denied" as const }, "denied"],
    [{ canPush: false }, "unsupported"],
    [{ userAgent: "Mozilla/5.0 (Linux; Android 14)", standalone: false }, "available"],
  ])("%j: %s", (change, expected) => {
    expect(possibility({ ...base, ...change })).toBe(expected);
  });

  it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X)", "iPhone", 5, "iPhone"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.4", "MacIntel", 5, "iPad"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0, "Mac"],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8)", "Linux armv8l", 5, "Android"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Win32", 0, "Windows"],
    ["Mozilla/5.0 (X11; Linux x86_64)", "Linux x86_64", 0, "Computer"],
  ])("%s", (userAgent, platform, touchPoints, kind) => {
    expect(deviceKind({ userAgent, platform, touchPoints })).toBe(kind);
  });
});
