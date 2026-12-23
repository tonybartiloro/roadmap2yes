import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import { renderGuestInvite } from "@/lib/email/templates";
import { resendInviteEmail, sendInviteEmail } from "./client";
import { previewDocument } from "./preview";

const fetchMock = vi.fn();
beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const card = { linkId: "l", event: "wedding", guestId: "g", hash: "h", seen: "1.2.3.4", gif: new Blob(["GIF89a"]) } as const;
const sentFields = () => {
  const body = fetchMock.mock.calls[0]![1].body as FormData;
  return Object.fromEntries([...body.entries()].filter(([name]) => name !== "gif"));
};

describe("the two ways to send", () => {
  it("the one of everybody never says `confirmed`, whatever it is given", async () => {
    fetchMock.mockResolvedValue(Response.json({ kind: "uncertain", sendId: "s" }));
    expect(await sendInviteEmail(card, "seen")).toEqual({ kind: "uncertain", sendId: "s" });
    expect(sentFields()).toEqual({ linkId: "l", event: "wedding", guestId: "g", hash: "h", seen: "1.2.3.4", after: "seen" });
  });

  it("Manda di nuovo names the email it repeats", async () => {
    fetchMock.mockResolvedValue(Response.json({ kind: "sent", sendId: "s", used: 1, cap: 300 }));
    await resendInviteEmail(card, "seen");
    expect(sentFields()).toMatchObject({ after: "seen", confirmed: "seen" });
  });

  it.each([
    ["no session, from the proxy", () => new Response(null, { status: 401 }), { kind: "stop", why: "session" }],
    ["too long for the platform", () => new Response("too large", { status: 413 }), { kind: "skip", why: "too_big" }],
    ["the function died", () => new Response("<html>", { status: 504 }), { kind: "lost" }],
    ["the page of the outage", () => new Response("<html>", { status: 200 }), { kind: "lost" }],
    ["JSON of someone else", () => Response.json({ error: "x" }), { kind: "lost" }],
  ])("%s", async (_, response, expected) => {
    fetchMock.mockImplementation(async () => response());
    expect(await sendInviteEmail(card, null)).toEqual(expected);
    expect(sentFields()["after"]).toBe("");
  });

  it("the connection drops: nobody knows, and it is not tried again", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await sendInviteEmail(card, null)).toEqual({ kind: "lost" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("previewDocument", () => {
  it("the same email, with the GIF inside and links that open nothing", async () => {
    const { html } = renderGuestInvite({
      content: sampleContent("wedding"),
      subject: "Oggetto",
      body: "Ciao $& <head> cid:invito",
      deadline: null,
      url: "https://app.example.test/rsvp/finto",
      updated: false,
    });
    const bytes = new Uint8Array(100_000).map((_, i) => i);
    const shown = await previewDocument(html, new Blob([bytes]));
    const image = `data:image/gif;base64,${Buffer.from(bytes).toString("base64")}`;
    expect(shown).toContain(`<img class="gi-ink" src="${image}"`);
    expect(shown.replace(image, "cid:invito").replace('<base target="_blank">', "")).toBe(html);
  });
});
