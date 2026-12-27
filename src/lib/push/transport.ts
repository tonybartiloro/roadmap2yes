import "server-only";
import https from "node:https";
import type { ClientRequest, IncomingMessage } from "node:http";

/**
 * The only place that opens a connection to a push service. On its own so that the tests can put a local
 * stand-in here; node never follows a redirect.
 */
export function openRequest(
  url: string,
  options: { method: "POST"; headers: Record<string, string> },
  onResponse: (response: IncomingMessage) => void,
): ClientRequest {
  // Under tests (Vitest, CI, the e2e servers) a real push service is never called: only with a local
  // stand-in in place. A Vercel deployment is never a test.
  const env = process.env;
  const testing = !env["VERCEL"] && Boolean(env["VITEST"] || env["CI"] || env["E2E_CLOCK"] === "1");
  if (testing && env["E2E_PUSH_STAND_IN"] !== "1") throw new Error("no_stand_in");
  // a new connection each time: "never opened" must be told apart from "opened and silent"
  return https.request(url, { ...options, agent: false }, onResponse);
}
