import "server-only";
import { StorageError, type ServiceKind } from "./errors";
import type { StorageDeps } from "./types";

export const CALL_MS = 20_000;
export const DATA_MS = 120_000;

export type Call = {
  method?: string;
  headers?: Record<string, string>;
  body?: Uint8Array | string;
  timeout?: number;
};

/**
 * `fetch` without its messages (they carry the address) and with a limit on the wait for the answer. The limit
 * stops at the headers: a long download read by the caller is not cut.
 */
export async function send(
  kind: ServiceKind,
  deps: StorageDeps,
  url: string,
  call: Call = {},
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), call.timeout ?? CALL_MS);
  try {
    return await (deps.fetch ?? fetch)(url, {
      method: call.method ?? "GET",
      headers: call.headers,
      body: call.body as BodyInit | undefined,
      // 308 is Drive's "resume incomplete", not a redirect to follow.
      redirect: "manual",
      signal: controller.signal,
      cache: "no-store",
    });
  } catch {
    throw new StorageError(kind, controller.signal.aborted ? "TEMPO" : "RETE");
  } finally {
    clearTimeout(timer);
  }
}

/** The body as text; a connection that dies while reading is `RETE`. */
export async function text(kind: ServiceKind, response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    throw new StorageError(kind, "RETE", response.status);
  }
}

export type Json = Record<string, unknown>;

export async function json(kind: ServiceKind, response: Response): Promise<Json> {
  const body = await text(kind, response);
  try {
    const value: unknown = JSON.parse(body);
    return typeof value === "object" && value !== null ? (value as Json) : {};
  } catch {
    return {};
  }
}

export const object = (value: unknown): Json =>
  typeof value === "object" && value !== null ? (value as Json) : {};
export const string = (value: unknown): string => (typeof value === "string" ? value : "");
