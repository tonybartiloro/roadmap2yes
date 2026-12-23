import { describe, expect, it } from "vitest";
import { emailHasFault, emailNotOff } from "./email-status";

describe("email status for the pages", () => {
  it("only a real `off` is shown as off: `unknown` never is", () => {
    expect(emailNotOff({ state: "on" })).toBe(true);
    expect(emailNotOff({ state: "unknown" })).toBe(true);
    expect(emailNotOff({ state: "off" })).toBe(false);
  });

  it("a fault is a refused access or a secret that cannot be read; nothing else", () => {
    for (const problem of ["access_refused", "secret_unreadable", "secret_key_missing"] as const) {
      expect(emailHasFault({ problem })).toBe(true);
    }
    for (const problem of [null, "database", "not_configured", "smtp_production"] as const) {
      expect(emailHasFault({ problem })).toBe(false);
    }
  });

  it("a refused access is off and a fault at once: Home shows the notice, not 'spente'", () => {
    const refused = { state: "off", problem: "access_refused" } as const;
    expect(emailNotOff(refused)).toBe(false);
    expect(emailHasFault(refused)).toBe(true);
  });
});
