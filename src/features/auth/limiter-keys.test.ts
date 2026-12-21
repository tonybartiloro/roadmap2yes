import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  clientIp,
  emailLimiterKey,
  ipLimiterKey,
  limiterKey,
  recoveryEmailKey,
  recoveryIpKey,
} from "./limiter-keys";

const SECRET = "test-secret-not-real";
const headers = (values: Record<string, string>) => ({
  get: (name: string) => values[name.toLowerCase()] ?? null,
});

describe("limiter keys", () => {
  it("is a bytea literal of 32 bytes (64 hex digits)", () => {
    expect(limiterKey(SECRET, "email", "a@example.test")).toMatch(/^\\x[0-9a-f]{64}$/);
  });

  it("is deterministic, depends on the secret and never contains the value", () => {
    const key = limiterKey(SECRET, "email", "a@example.test");
    expect(limiterKey(SECRET, "email", "a@example.test")).toBe(key);
    expect(limiterKey("another-secret", "email", "a@example.test")).not.toBe(key);
    expect(key).not.toContain("example");
  });

  it("keeps email and ip keys apart even for the same string", () => {
    expect(limiterKey(SECRET, "email", "10.0.0.1")).not.toBe(limiterKey(SECRET, "ip", "10.0.0.1"));
  });

  it("normalizes the email (case and spaces)", () => {
    expect(emailLimiterKey(SECRET, "  Tito@Example.TEST ")).toBe(
      emailLimiterKey(SECRET, "tito@example.test"),
    );
  });

  it("has no ip key when the ip is unknown", () => {
    expect(ipLimiterKey(SECRET, null)).toBeNull();
    expect(ipLimiterKey(SECRET, "203.0.113.7")).toMatch(/^\\x[0-9a-f]{64}$/);
  });
});

describe("recovery keys (ADR-0009)", () => {
  it("are 32-byte bytea literals, apart from the login keys", () => {
    const key = recoveryEmailKey(SECRET, "a@example.test");
    expect(key).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(key).not.toBe(emailLimiterKey(SECRET, "a@example.test"));
    expect(recoveryIpKey(SECRET, "203.0.113.7")).not.toBe(ipLimiterKey(SECRET, "203.0.113.7"));
    expect(recoveryEmailKey(SECRET, "10.0.0.1")).not.toBe(recoveryIpKey(SECRET, "10.0.0.1"));
  });

  it("have the r2y-recovery prefix in the MAC input", () => {
    const digest = createHmac("sha256", SECRET).update("r2y-recovery:email:a@example.test").digest("hex");
    expect(recoveryEmailKey(SECRET, " A@Example.test ")).toBe(`\\x${digest}`);
  });

  it("bucket IPv6 to its /64 and leave IPv4 as is", () => {
    expect(recoveryIpKey(SECRET, "2001:db8:1:2:aaaa::1")).toBe(
      recoveryIpKey(SECRET, "2001:db8:1:2:bbbb::9"),
    );
    expect(recoveryIpKey(SECRET, "2001:db8:1:3::1")).not.toBe(
      recoveryIpKey(SECRET, "2001:db8:1:2::1"),
    );
    expect(recoveryIpKey(SECRET, "203.0.113.7")).not.toBe(recoveryIpKey(SECRET, "203.0.113.8"));
    expect(recoveryIpKey(SECRET, null)).toBeNull();
  });
});

describe("clientIp", () => {
  it("takes the first hop of x-forwarded-for", () => {
    expect(clientIp(headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.2" }))).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, accepts IPv6", () => {
    expect(clientIp(headers({ "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIp(headers({ "x-forwarded-for": "2001:db8::1" }))).toBe("2001:db8::1");
  });

  it("returns null when missing or not shaped like an address", () => {
    expect(clientIp(headers({}))).toBeNull();
    expect(clientIp(headers({ "x-forwarded-for": "not an ip; drop table" }))).toBeNull();
  });
});
