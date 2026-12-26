import { describe, expect, it } from "vitest";
import { rightAddress } from "./one-address";

const PRODUCTION = {
  VERCEL_ENV: "production",
  VERCEL_PROJECT_PRODUCTION_URL: "app.vercel.app",
  VERCEL_URL: "app-1a2b-team.vercel.app",
};
const ask = (
  host: string,
  {
    path = "/altro/foto-ospiti/drive?x=1",
    method = "GET",
    headers = {},
    env = PRODUCTION as Record<string, string>,
  } = {},
) => {
  const url = new URL(path, "https://any.example.test");
  const to = rightAddress(
    {
      method,
      headers: new Headers({ host, ...headers }),
      nextUrl: { pathname: path.split("?")[0]!, search: url.search },
    },
    env,
  );
  return to?.href ?? null;
};

describe("one address for the app", () => {
  it("another Vercel name goes to the right one, same page", () => {
    expect(ask("app-team.vercel.app")).toBe("https://app.vercel.app/altro/foto-ospiti/drive?x=1");
    expect(ask("APP-team.vercel.app", { path: "/", method: "HEAD" })).toBe(
      "https://app.vercel.app/",
    );
  });

  it("the right one, one deployment and other domains stay", () => {
    for (const host of [
      "app.vercel.app",
      "app-1a2b-team.vercel.app",
      "www.example.test",
      "vercel.app.example.test",
    ])
      expect(ask(host), host).toBeNull();
  });

  it("writes, the API and the parts of an open page stay", () => {
    expect(ask("app-team.vercel.app", { method: "POST" })).toBeNull();
    expect(ask("app-team.vercel.app", { path: "/api/cron/daily" })).toBeNull();
    expect(ask("app-team.vercel.app", { headers: { "sec-fetch-dest": "empty" } })).toBeNull();
    expect(
      ask("app-team.vercel.app", { headers: { "sec-fetch-dest": "document" } }),
    ).not.toBeNull();
  });

  it("only in production", () => {
    expect(
      ask("app-team.vercel.app", { env: { ...PRODUCTION, VERCEL_ENV: "preview" } }),
    ).toBeNull();
    expect(ask("app-team.vercel.app", { env: {} })).toBeNull();
  });

  it("a wrong setting moves nobody", () => {
    expect(
      ask("app-team.vercel.app", { env: { ...PRODUCTION, NEXT_PUBLIC_SITE_URL: "nozze" } }),
    ).toBeNull();
  });

  it("a path cannot choose the host", () => {
    expect(new URL(ask("app-team.vercel.app", { path: "//evil.example.test/a" })!).host).toBe(
      "app.vercel.app",
    );
  });

  it("the site moves to its own domain: the old names follow", () => {
    const env = { ...PRODUCTION, NEXT_PUBLIC_SITE_URL: "https://nozze.example.test" };
    expect(ask("app.vercel.app", { env, path: "/rsvp/abc" })).toBe(
      "https://nozze.example.test/rsvp/abc",
    );
  });
});
