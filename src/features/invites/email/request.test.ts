import { describe, expect, it, vi } from "vitest";
import { makeInviteGif, withBlock } from "../../../../tests/support/invite-gif";
import { MAX_EMAIL_BODY_BYTES, MAX_EMAIL_GIF_BYTES } from "./answer";
import { isInviteGif } from "./gif-check";
import { isSameOrigin, readEmailRequest, readLimited } from "./request";

const GIF = makeInviteGif();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FIELDS = { linkId: id(1), event: "wedding", guestId: id(2), hash: "a".repeat(64), after: "", seen: "1a.2b.3c.4d" };

const patched = (at: number, ...bytes: number[]) => {
  const copy = GIF.slice();
  copy.set(bytes, at);
  return copy;
};

describe("isInviteGif", () => {
  it("takes what the app makes", () => {
    expect(isInviteGif(GIF)).toBe(true);
    expect(isInviteGif(makeInviteGif({ frames: 1 }))).toBe(true);
  });

  it.each([
    ["nothing", new Uint8Array()],
    ["another kind of file with the right end", Uint8Array.from([...Buffer.from("<html>".repeat(20)), 0x3b])],
    ["the old version", patched(4, 0x37)],
    ["another size", makeInviteGif({ width: 450, height: 360 })],
    ["the right size written over another one", patched(6, 0x68, 0x01, 0xc3, 0x01)],
    ["a loop", makeInviteGif({ repeat: 0 })],
    ["a comment", withBlock(GIF, [0x21, 0xfe, 2, 65, 66, 0])],
    ["a block nobody knows", withBlock(GIF, [0x99, 0, 0])],
    ["cut before the end", GIF.slice(0, -1)],
    ["cut in the middle, with the right last byte", Uint8Array.from([...GIF.subarray(0, 60), 0x3b])],
    ["something after the end", Uint8Array.from([...GIF, 1, 2, 0x3b])],
    ["the start and the end alone", Uint8Array.from([...GIF.subarray(0, 10), 0, 0, 0, 0x3b])],
    ["over 3 MB", withBlock(GIF, Array.from({ length: MAX_EMAIL_GIF_BYTES }, () => 0))],
  ])("refuses %s", (_, bytes) => {
    expect(isInviteGif(bytes)).toBe(false);
  });
});

describe("isSameOrigin", () => {
  it.each([
    [{ origin: "https://app.example.test", host: "app.example.test" }, true],
    [{ origin: "http://127.0.0.1:3311", host: "127.0.0.1:3311" }, true],
    [{ origin: "https://app.example.test", "x-forwarded-host": "app.example.test", host: "inside" }, true],
    [{ origin: "https://other.example.test", host: "app.example.test" }, false],
    [{ origin: "https://app.example.test:444", host: "app.example.test" }, false],
    [{ origin: "null", host: "app.example.test" }, false],
    [{ host: "app.example.test" }, false],
    [{ origin: "https://app.example.test" }, false],
  ] as [Record<string, string>, boolean][])("%o -> %s", (headers, expected) => {
    expect(isSameOrigin(new Headers(headers))).toBe(expected);
  });
});

function form(fields: Record<string, string> = {}, gif: Blob | null = new Blob([GIF])): FormData {
  const body = new FormData();
  for (const [name, value] of Object.entries({ ...FIELDS, ...fields })) body.set(name, value);
  if (gif) body.set("gif", gif, "foto.png");
  return body;
}
const read = (body: BodyInit, headers: Record<string, string> = {}) =>
  readEmailRequest(new Request("http://localhost/x", { method: "POST", body, headers, duplex: "half" } as RequestInit));

describe("readLimited", () => {
  const post = (body: string) => new Request("http://localhost/x", { method: "POST", body });

  it("the limit of the caller: at the limit it is read, one byte over is not", async () => {
    expect(await readLimited(post("12345"), 5)).toEqual(new TextEncoder().encode("12345"));
    expect(await readLimited(post("123456"), 5)).toBeNull();
  });
});

describe("readEmailRequest", () => {
  it("the fields and the bytes, whatever the file is called", async () => {
    const { linkId, event, guestId, hash } = FIELDS;
    const card = { linkId, event, guestId, hash };
    expect(await read(form())).toEqual({ ok: true, data: { card, after: null, seen: FIELDS.seen, confirmed: false, gif: GIF } });
  });

  it("`confirmed` counts only for the email that was seen: a bare yes is refused", async () => {
    const good = await read(form({ after: id(9), confirmed: id(9) }));
    expect(good.ok && good.data).toMatchObject({ after: id(9), confirmed: true });
    const wrongs: Record<string, string>[] = [
      { confirmed: id(9) },
      { after: id(8), confirmed: id(9) },
      { after: id(9), confirmed: "true" },
    ];
    for (const wrong of wrongs) {
      expect(await read(form(wrong))).toEqual({ ok: false, answer: { kind: "stop", why: "bad_request" } });
    }
  });

  it("anything else is refused", async () => {
    const twice = form();
    twice.append("guestId", id(3));
    const bodies = [
      form({ linkId: "x" }),
      form({ event: "dinner" }),
      form({ hash: "" }),
      form({ seen: "" }), // nobody sends what was not on a screen
      form({ seen: "anna@example.test" }),
      form({ to: "anna@example.test" }), // the address never comes from here
      form({}, null),
      twice,
      JSON.stringify(FIELDS),
    ];
    for (const body of bodies) {
      expect(await read(body)).toEqual({ ok: false, answer: { kind: "stop", why: "bad_request" } });
    }
    expect(await read(form({}, new Blob(["GIF89a"])))).toEqual({ ok: false, answer: { kind: "skip", why: "bad_gif" } });
  });

  it("declared too long: not one byte is read", async () => {
    const pull = vi.fn();
    const body = new ReadableStream({ pull }, { highWaterMark: 0 });
    const headers = { "content-type": "multipart/form-data; boundary=x", "content-length": String(MAX_EMAIL_BODY_BYTES + 1) };
    expect(await read(body, headers)).toEqual({ ok: false, answer: { kind: "skip", why: "too_big" } });
    expect(pull).not.toHaveBeenCalled();
  });

  it("endless without saying so: stopped at the limit", async () => {
    let given = 0;
    const cancel = vi.fn();
    const body = new ReadableStream({
      pull(controller) {
        given += 100_000;
        controller.enqueue(new Uint8Array(100_000));
      },
      cancel,
    });
    const headers = { "content-type": "multipart/form-data; boundary=x", "content-length": "10" };
    expect(await read(body, headers)).toEqual({ ok: false, answer: { kind: "skip", why: "too_big" } });
    expect(given).toBeLessThan(MAX_EMAIL_BODY_BYTES + 400_000);
    expect(cancel).toHaveBeenCalled();
  });

  it("cut off halfway: a refusal, not a crash", async () => {
    const body = new ReadableStream({
      pull(controller) {
        controller.error(new Error("aborted"));
      },
    });
    expect(await read(body, { "content-type": "multipart/form-data; boundary=x" })).toEqual({
      ok: false,
      answer: { kind: "stop", why: "bad_request" },
    });
  });
});
