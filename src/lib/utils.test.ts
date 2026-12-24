import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("joins class names and drops falsy values", () => {
    expect(cn("a", false, undefined, null, "b")).toBe("a b");
  });
  it("lets the last Tailwind utility win", () => {
    expect(cn("px-2 text-sm", "px-4")).toBe("text-sm px-4");
  });
  it("keeps the custom sizes and shadows next to a colour (FEAT-2026-029)", () => {
    expect(cn("text-page text-foreground")).toBe("text-page text-foreground");
    expect(cn("text-section", "text-primary")).toBe("text-section text-primary");
    expect(cn("shadow-card shadow-black/10")).toBe("shadow-card shadow-black/10");
    expect(cn("text-2xl", "text-page")).toBe("text-page");
    expect(cn("shadow-md", "shadow-bar")).toBe("shadow-bar");
  });
  it("supports conditional objects and arrays", () => {
    expect(cn(["a", { b: true, c: false }])).toBe("a b");
  });
});
