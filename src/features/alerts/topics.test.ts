// @vitest-environment node
import { describe, expect, it } from "vitest";
import { TOPICS } from "./texts";

/** RFC 8030 asks for at most 32 characters of the base64url alphabet; Apple also refuses what cannot be decoded. */
describe("the topics of the alerts", () => {
  it.each(Object.values(TOPICS))("%s is valid base64url for every service", (topic) => {
    expect(topic).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
    expect(topic.length % 4).not.toBe(1);
  });
});
