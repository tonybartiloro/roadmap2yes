import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TEXTS } from "@/domain/email-texts";
import { callEmailTextAction, countChars, isLostSessionError, NEXT_UNEXPECTED_RESPONSE, sameTexts, settleDraft } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("callEmailTextAction", () => {
  it("returns the action's answer", async () => {
    expect(await callEmailTextAction(() => Promise.resolve(7))).toEqual({ ok: true, result: 7 });
  });

  it("a proxy redirect to /accesso (the action reply is an HTML page) is the session", async () => {
    const call = () => Promise.reject(new Error("An unexpected response was received from the server."));
    expect(await callEmailTextAction(call)).toEqual({ ok: false, reason: "session" });
  });

  it("a fetch-level failure is the network", async () => {
    expect(await callEmailTextAction(() => Promise.reject(new TypeError("Failed to fetch")))).toEqual({ ok: false, reason: "network" });
    expect(await callEmailTextAction(() => Promise.reject(new TypeError("Load failed")))).toEqual({ ok: false, reason: "network" });
  });

  it("offline is the network, whatever the error", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(await callEmailTextAction(() => Promise.reject(new Error("x")))).toEqual({ ok: false, reason: "network" });
  });

  it("never throws, even for a non-Error rejection", async () => {
    expect(await callEmailTextAction(() => Promise.reject("boom"))).toEqual({ ok: false, reason: "error" });
  });

  it("a 500 or a timeout (the server's own text, or any other error) is 'error', not the session", async () => {
    expect(await callEmailTextAction(() => Promise.reject(new Error("Body exceeded 1 MB limit")))).toEqual({ ok: false, reason: "error" });
    expect(await callEmailTextAction(() => Promise.reject(new Error("FUNCTION_INVOCATION_TIMEOUT")))).toEqual({ ok: false, reason: "error" });
  });

  it("the session message is the one the INSTALLED Next throws for a non-RSC reply", () => {
    const reducer = readFileSync(
      "node_modules/next/dist/client/components/router-reducer/reducers/server-action-reducer.js",
      "utf8",
    );
    expect(reducer).toContain(`'${NEXT_UNEXPECTED_RESPONSE}'`);
    expect(isLostSessionError(new Error(NEXT_UNEXPECTED_RESPONSE))).toBe(true);
    expect(isLostSessionError(new Error("x"))).toBe(false);
  });
});

describe("countChars", () => {
  it("counts normalised code points: emoji is one, edges and CRLF as the server", () => {
    expect(countChars("  ciao  ")).toBe(4);
    expect(countChars("a😀b")).toBe(3);
    expect(countChars("a\r\nb")).toBe(3);
    expect(countChars("   ")).toBe(0);
  });
});

describe("settleDraft", () => {
  it("empty or default fields give the defaults; a changed one stays", () => {
    const { texts, invalid } = settleDraft("invite", { subject: "  ", greeting: "Ehi", body: "" });
    expect(invalid).toEqual([]);
    expect(texts).toEqual({ subject: DEFAULT_TEXTS.invite.subject, greeting: "Ehi", body: DEFAULT_TEXTS.invite.body });
  });

  it("lists the first reason per field and shows the default for it", () => {
    const { texts, invalid } = settleDraft("reminder", { subject: null, greeting: "{partner}", body: "x".repeat(1001) });
    expect(invalid).toEqual([
      { field: "greeting", reason: "unknown_placeholder", token: "{partner}" },
      { field: "body", reason: "too_long" },
    ]);
    expect(texts).toEqual(DEFAULT_TEXTS.reminder);
  });

  it("an unchanged draft is the saved texts: 'nothing to save'", () => {
    const saved = settleDraft("digest", { subject: "A", greeting: "B", body: "C" }).texts;
    expect(sameTexts(saved, settleDraft("digest", { subject: " A ", greeting: "B", body: "C\r\n" }).texts)).toBe(true);
    expect(sameTexts(saved, settleDraft("digest", { subject: "A", greeting: "B", body: "D" }).texts)).toBe(false);
  });
});
