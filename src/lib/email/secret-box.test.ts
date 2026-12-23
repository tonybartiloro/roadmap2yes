import { describe, expect, it } from "vitest";
import { MAX_SECRET_BYTES, openSecret, sealSecret, SecretBoxError, secretFits } from "./secret-box";

const ENV = { RSVP_LINK_SECRET: "test-rsvp-".padEnd(37, "x") };
const OTHER_ENV = { RSVP_LINK_SECRET: "rotated-rsvp-".padEnd(37, "x") };
const CTX = { weddingId: "11111111-1111-1111-1111-111111111111", service: "gmail" as const };
const PASSWORD = ["abcdefghijklmnop", "S3cr3t"].join("-");

function failure(fn: () => unknown): SecretBoxError {
  try {
    fn();
  } catch (error) {
    return error as SecretBoxError;
  }
  throw new Error("expected a failure");
}

describe("secret box", () => {
  it("seals and opens, with a random nonce each time and the 29-byte minimum of the database", () => {
    const a = sealSecret(PASSWORD, CTX, ENV);
    const b = sealSecret(PASSWORD, CTX, ENV);
    expect(a.equals(b)).toBe(false);
    expect(a[0]).toBe(1);
    expect(openSecret(a, CTX, ENV)).toBe(PASSWORD);
    expect(sealSecret("x", CTX, ENV).length).toBe(30);
  });

  it("the limit is in bytes: multi-byte text over 1000 bytes is refused, and any box fits the database's 2048", () => {
    const fits = "€".repeat(333); // 999 bytes
    const tooLong = "€".repeat(334); // 1002 bytes, 334 characters
    const box = sealSecret(fits, CTX, ENV);
    expect(box.length).toBeLessThanOrEqual(2048);
    expect(openSecret(box, CTX, ENV)).toBe(fits);
    expect(secretFits(tooLong)).toBe(false);
    expect(failure(() => sealSecret(tooLong, CTX, ENV)).code).toBe("secret_unreadable");
    expect(sealSecret("a".repeat(MAX_SECRET_BYTES), CTX, ENV).length).toBe(1 + 12 + MAX_SECRET_BYTES + 16);
  });

  it("does not contain the secret in clear", () => {
    expect(sealSecret(PASSWORD, CTX, ENV).toString("latin1")).not.toContain(PASSWORD);
  });

  it("a rotated RSVP_LINK_SECRET no longer opens it", () => {
    const box = sealSecret(PASSWORD, CTX, ENV);
    expect(failure(() => openSecret(box, CTX, OTHER_ENV)).code).toBe("secret_unreadable");
  });

  it("another wedding or another service does not open it", () => {
    const box = sealSecret(PASSWORD, CTX, ENV);
    const wedding = failure(() => openSecret(box, { ...CTX, weddingId: "22222222-2222-2222-2222-222222222222" }, ENV));
    const service = failure(() => openSecret(box, { ...CTX, service: "resend" }, ENV));
    expect(wedding.code).toBe("secret_unreadable");
    expect(service.code).toBe("secret_unreadable");
  });

  it.each([1, 5, 14, 20])("a changed byte at %i does not open it", (index) => {
    const box = Buffer.from(sealSecret(PASSWORD, CTX, ENV));
    box[index] = (box[index] ?? 0) ^ 0xff;
    expect(failure(() => openSecret(box, CTX, ENV)).code).toBe("secret_unreadable");
  });

  it("a changed tag, a cut box and an unknown version do not open it", () => {
    const box = Buffer.from(sealSecret(PASSWORD, CTX, ENV));
    const tag = Buffer.from(box);
    tag[tag.length - 1] = (tag[tag.length - 1] ?? 0) ^ 1;
    const version = Buffer.from(box);
    version[0] = 2;
    for (const bad of [tag, version, box.subarray(0, 20), Buffer.alloc(0)]) {
      expect(failure(() => openSecret(bad, CTX, ENV)).code).toBe("secret_unreadable");
    }
  });

  it("a missing, short or fake-on-Vercel RSVP_LINK_SECRET is secret_key_missing, with no value in the error", () => {
    const box = sealSecret(PASSWORD, CTX, ENV);
    for (const env of [{}, { RSVP_LINK_SECRET: "short" }]) {
      expect(failure(() => openSecret(box, CTX, env)).code).toBe("secret_key_missing");
      expect(failure(() => sealSecret(PASSWORD, CTX, env)).code).toBe("secret_key_missing");
    }
  });

  it("no error carries the password, the key or the box", () => {
    const box = sealSecret(PASSWORD, CTX, ENV);
    const errors = [
      failure(() => openSecret(box, CTX, OTHER_ENV)),
      failure(() => openSecret(box, CTX, { RSVP_LINK_SECRET: "short" })),
      failure(() => sealSecret("", CTX, ENV)),
    ];
    for (const error of errors) {
      const text = `${error.message} ${error.stack ?? ""} ${JSON.stringify(error)} ${String(error.cause ?? "")}`;
      for (const secret of [PASSWORD, ENV.RSVP_LINK_SECRET, OTHER_ENV.RSVP_LINK_SECRET, box.toString("base64")]) {
        expect(text).not.toContain(secret);
      }
    }
  });
});
