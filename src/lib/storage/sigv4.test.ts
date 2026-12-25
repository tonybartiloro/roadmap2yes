import { describe, expect, it } from "vitest";
import { presign, sha256Hex, signature, signRequest } from "./sigv4";

// The published examples of the AWS S3 documentation ("Signature Calculations"), with its example keys.
const KEY_ID = "AKIAIOSFODNN7EXAMPLE";
const SECRET = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";
const DATE = "20130524T000000Z";
const credentials = { keyId: KEY_ID, secret: SECRET, region: "us-east-1" };
const origin = "https://examplebucket.s3.amazonaws.com";

describe("Signature V4", () => {
  it("presigned GET", () => {
    const url = presign({
      ...credentials,
      method: "GET",
      origin,
      path: "/test.txt",
      expires: 86400,
      date: DATE,
    });
    expect(url).toContain(
      "X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });

  it("GET object with a range, signed in the header", () => {
    const signed = signature({
      method: "GET",
      path: "/test.txt",
      query: {},
      secret: SECRET,
      region: "us-east-1",
      date: DATE,
      payloadHash: sha256Hex(""),
      headers: {
        host: "examplebucket.s3.amazonaws.com",
        range: "bytes=0-9",
        "x-amz-content-sha256": sha256Hex(""),
        "x-amz-date": DATE,
      },
    });
    expect(signed.signature).toBe(
      "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
    const request = signRequest({
      ...credentials,
      method: "GET",
      origin,
      path: "/test.txt",
      headers: { range: "bytes=0-9" },
      date: DATE,
    });
    expect(request.headers.authorization).toContain(`Signature=${signed.signature}`);
    expect(request.headers).not.toHaveProperty("host");
  });

  it("list objects, with a query", () => {
    const request = signRequest({
      ...credentials,
      method: "GET",
      origin,
      path: "/",
      query: { "max-keys": 2, prefix: "J" },
      date: DATE,
    });
    expect(request.url).toBe(`${origin}/?max-keys=2&prefix=J`);
    expect(request.headers.authorization).toContain(
      "Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7",
    );
  });
});
