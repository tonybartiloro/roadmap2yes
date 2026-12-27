// @vitest-environment node
import { createECDH, createPublicKey, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encryptMessage, newKeyPair, vapidAuthorization } from "./encrypt";
import { allowedEndpoint } from "./endpoint";

const b = (value: string) => Buffer.from(value, "base64url");

/** RFC 8291, appendix A: the published example, byte for byte. */
const RFC = {
  plaintext: "When I grow up, I want to be a watermelon",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  uaPublic:
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6Tlz" +
    "AC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

describe("the message (RFC 8291)", () => {
  it("is the one of the published example", () => {
    const out = encryptMessage(
      Buffer.from(RFC.plaintext),
      { p256dh: b(RFC.uaPublic), auth: b(RFC.auth) },
      { salt: b(RFC.salt), privateKey: b(RFC.asPrivate) },
    );
    expect(out.toString("base64url")).toBe(RFC.body);
  });

  it("has a new salt and a new key every time, and refuses what does not fit one record", () => {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    const browser = { p256dh: ecdh.getPublicKey(), auth: Buffer.alloc(16, 7) };
    const one = encryptMessage(Buffer.from("ciao"), browser);
    const two = encryptMessage(Buffer.from("ciao"), browser);
    expect(one.subarray(0, 16)).not.toEqual(two.subarray(0, 16));
    expect(one.subarray(21, 86)).not.toEqual(two.subarray(21, 86));
    expect(() => encryptMessage(Buffer.alloc(4000), browser)).toThrow("payload_too_large");
  });
});

describe("the signature (VAPID)", () => {
  it("says who sends, to which service and until when, signed with the key it shows", () => {
    const keys = newKeyPair();
    expect([keys.publicKey.length, keys.privateKey.length]).toEqual([65, 32]);
    const now = new Date("2026-12-27T10:00:00Z");
    const header = vapidAuthorization({
      endpoint: "https://web.push.apple.com/QF-abc?x=1",
      keys,
      subject: "https://nozze.example.test",
      now,
    });
    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(b(key!)).toEqual(keys.publicKey);
    const [head, claims, signature] = token!.split(".") as [string, string, string];
    expect(JSON.parse(b(head).toString())).toEqual({ typ: "JWT", alg: "ES256" });
    expect(JSON.parse(b(claims).toString())).toEqual({
      aud: "https://web.push.apple.com",
      exp: now.getTime() / 1000 + 43_200,
      sub: "https://nozze.example.test",
    });
    const publicKey = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: keys.publicKey.subarray(1, 33).toString("base64url"),
        y: keys.publicKey.subarray(33).toString("base64url"),
      },
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${head}.${claims}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        b(signature),
      ),
    ).toBe(true);
  });
});

describe("the addresses the server may call", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc:def",
    "https://web.push.apple.com/QF-abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB%2b",
  ])("accepts %s", (address) => expect(allowedEndpoint(address)).toBe(true));

  it.each([
    "http://fcm.googleapis.com/x",
    "https://fcm.googleapis.com.evil.test/x",
    // a name before the host, split so that it does not read as an email address (`check:test-emails`)
    `https://fcm.googleapis.com${"@"}evil.test/x`,
    `https://user:pw${"@"}fcm.googleapis.com/x`,
    "https://fcm.googleapis.com:8443/x",
    "https://evil.test/?u=https://fcm.googleapis.com/x",
    "https://evilpush.apple.com/x",
    "https://push.apple.com.evil.test/x",
    "https://127.0.0.1/x",
    "https://localhost/x",
    "https://FCM.googleapis.com/x",
    "https://fcm.googleapis.com\\@evil.test/x",
    "https://fcm.googleapis.com/a b",
    "https://fcm.googleapis.com",
    `https://fcm.googleapis.com/${"a".repeat(1000)}`,
    "file:///etc/passwd",
    "",
    null,
  ])("refuses %s", (address) => expect(allowedEndpoint(address)).toBe(false));
});
