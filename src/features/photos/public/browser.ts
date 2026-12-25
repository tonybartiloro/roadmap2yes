/** What the engine needs from the browser: our server, the sends, the fingerprint, the list kept for a reload. */
import {
  FINGERPRINT_SLICE_BYTES,
  type CaricoRequest,
  type GalleriaRequest,
} from "@/features/photos/contract";
import { makePreviews } from "./previews";
import type { EngineDeps, PendingFile, PutResult } from "./upload-engine";

const ANSWER_MS = 75_000;
/** No byte moving for this long = the send is lost. */
const STALL_MS = 60_000;

/** Our server's answer, whatever its status (refusals are answers too); null = none came. */
async function post<T>(path: string, request: unknown): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ANSWER_MS);
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    const answer = (await response.json()) as T & { ok?: unknown };
    return typeof answer?.ok === "boolean" ? answer : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const callCarico = <T>(request: CaricoRequest) => post<T>("/foto/dati/carico", request);
export const callGalleria = <T>(request: GalleriaRequest) =>
  post<T>("/foto/dati/galleria", request);

/** `XMLHttpRequest`: the only way to know how far a send has gone. */
function put(url: string, options: Parameters<EngineDeps["put"]>[1]): Promise<PutResult> {
  return new Promise((resolve) => {
    if (options.signal.aborted) return resolve({ status: 0, text: "" });
    const request = new XMLHttpRequest();
    let stall: ReturnType<typeof setTimeout>;
    const alive = () => {
      clearTimeout(stall);
      stall = setTimeout(() => request.abort(), STALL_MS);
    };
    const end = () => {
      clearTimeout(stall);
      options.signal.removeEventListener("abort", abort);
      resolve({ status: request.status, text: request.status ? request.responseText : "" });
    };
    const abort = () => request.abort();
    request.open("PUT", url);
    for (const [name, value] of Object.entries(options.headers)) {
      // The browser writes the length itself and refuses to be told.
      if (name.toLowerCase() !== "content-length") request.setRequestHeader(name, value);
    }
    request.upload.onprogress = (event) => {
      alive();
      options.onProgress(event.loaded);
    };
    request.onloadend = end;
    options.signal.addEventListener("abort", abort);
    alive();
    request.send(options.body);
  });
}

/** SHA-256 of the size, then the first and the last MB: enough to recognise the same file (BR14). */
export async function fingerprint(file: File): Promise<string> {
  const slice = FINGERPRINT_SLICE_BYTES;
  const data = new Blob([
    String(file.size),
    file.slice(0, slice),
    file.slice(Math.max(0, file.size - slice)),
  ]);
  // Older phones have no `blob.arrayBuffer()`.
  const digest = await crypto.subtle.digest("SHA-256", await new Response(data).arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const end = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
      resolve();
    };
    const timer = setTimeout(end, ms);
    signal.addEventListener("abort", end);
  });
}

/** The files chosen and not arrived, by name and size: no file is ever kept. */
export function pendingList(token: string) {
  const key = `r2y-foto:da-finire:${token.slice(0, 12)}`;
  const read = (): PendingFile[] => {
    try {
      const list: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
      return Array.isArray(list)
        ? list.filter(
            (f): f is PendingFile => typeof f?.name === "string" && typeof f?.bytes === "number",
          )
        : [];
    } catch {
      return [];
    }
  };
  const write = (list: PendingFile[]) => {
    try {
      if (list.length) window.localStorage.setItem(key, JSON.stringify(list.slice(-300)));
      else window.localStorage.removeItem(key);
    } catch {
      // A private window: nothing to remember, the page still works.
    }
  };
  const other = (a: PendingFile) => (b: PendingFile) => a.name !== b.name || a.bytes !== b.bytes;
  return {
    read,
    add: (file: PendingFile) => write([...read().filter(other(file)), file]),
    remove: (file: PendingFile) => write(read().filter(other(file))),
    clear: () => write([]),
  };
}

export function browserDeps(token: string, onPageChanged: () => void): EngineDeps {
  return {
    token,
    api: callCarico,
    put,
    previews: makePreviews,
    fingerprint,
    isOnline: () => navigator.onLine,
    sleep,
    thumbUrl: (blob) => URL.createObjectURL(blob),
    pending: pendingList(token),
    onPageChanged,
  };
}
