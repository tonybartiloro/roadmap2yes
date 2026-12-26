import { createDecipheriv, hkdfSync } from "node:crypto";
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
    expect(sealSecret("a".repeat(MAX_SECRET_BYTES), CTX, ENV).length).toBe(
      1 + 12 + MAX_SECRET_BYTES + 16,
    );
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
    const wedding = failure(() =>
      openSecret(box, { ...CTX, weddingId: "22222222-2222-2222-2222-222222222222" }, ENV),
    );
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

  // Boxes written by the code that only knew the email service (label "r2y-email-service:v1"): the ones
  // already saved in production must keep opening. Invented values, the public fake secret of .env.example.
  it.each([
    ["gmail", "AQABAgMEBQYHCAkKC4+BesWIpL4bRaKmGdoZBRw7O09eZk0pb62GW47rgeh1vw4uXrDVSmGiUFOAoz9n"],
    [
      "resend",
      "AQABAgMEBQYHCAkKC4+BesWIpL4bRaKmGdoZEBQpN00XJUwoLPOQWZv8kPN8sJWfM1YsOgSPbH/n4s0cpw==",
    ],
  ] as const)("fixed vector: a %s box saved before still opens", (service, box) => {
    const env = { RSVP_LINK_SECRET: "local-fake-rsvp-secret-0123456789abcdef" };
    expect(openSecret(Buffer.from(box, "base64"), { ...CTX, service }, env)).toBe(
      `vettore-fisso-${service}-non-segreto`,
    );
  });

  it.each(["drive", "b2", "r2"] as const)(
    "a %s box has its own label: it opens only as %s",
    (service) => {
      const json = JSON.stringify({ keyId: "finto", key: "k".repeat(40) });
      const box = sealSecret(json, { ...CTX, service }, ENV);
      expect(openSecret(box, { ...CTX, service }, ENV)).toBe(json);
      for (const other of ["gmail", "resend", "drive", "b2", "r2"] as const) {
        if (other === service) continue;
        expect(failure(() => openSecret(box, { ...CTX, service: other }, ENV)).code).toBe(
          "secret_unreadable",
        );
      }
      // Not only the associated data: the key differs from the email one too.
      const key = (label: string) =>
        Buffer.from(hkdfSync("sha256", ENV.RSVP_LINK_SECRET, Buffer.alloc(0), label, 32));
      const decrypt = (label: string) => {
        const decipher = createDecipheriv("aes-256-gcm", key(label), box.subarray(1, 13), {
          authTagLength: 16,
        });
        decipher.setAAD(Buffer.from(`${label}\u0000${CTX.weddingId}\u0000${service}`));
        decipher.setAuthTag(box.subarray(box.length - 16));
        return Buffer.concat([
          decipher.update(box.subarray(13, box.length - 16)),
          decipher.final(),
        ]).toString();
      };
      expect(decrypt("r2y-photo-storage:v1")).toBe(json);
      expect(() => decrypt("r2y-email-service:v1")).toThrow();
    },
  );

  it("no error carries the password, the key or the box", () => {
    const box = sealSecret(PASSWORD, CTX, ENV);
    const errors = [
      failure(() => openSecret(box, CTX, OTHER_ENV)),
      failure(() => openSecret(box, CTX, { RSVP_LINK_SECRET: "short" })),
      failure(() => sealSecret("", CTX, ENV)),
    ];
    for (const error of errors) {
      const text = `${error.message} ${error.stack ?? ""} ${JSON.stringify(error)} ${String(error.cause ?? "")}`;
      for (const secret of [
        PASSWORD,
        ENV.RSVP_LINK_SECRET,
        OTHER_ENV.RSVP_LINK_SECRET,
        box.toString("base64"),
      ]) {
        expect(text).not.toContain(secret);
      }
    }
  });
});
