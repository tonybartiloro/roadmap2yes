// The one interface that hides the services (plan "Storage interface"). Safe to import anywhere.

/** How the bytes travel: from the browser to the service, or through our server (Drive only). */
export type Way = "direct" | "relay";

/**
 * One piece to send with `PUT`: bytes `from` (included) to `to` (excluded) of the file, with these headers
 * and no others (the browser adds Content-Length by itself). In the relay way `url` is empty and `headers`
 * too: the caller puts its own address, and hands the piece to `append`.
 */
export type Send = { from: number; to: number; url: string; headers: Record<string, string> };

/** What `open` returned plus what the caller declared. `uploadRef` is secret: whoever has it can write. */
export type Upload = { ref: string; uploadRef: string; bytes: number; way: Way };

export type Plan = { sends: Send[]; parallel: number; received: number };

export type Storage = {
  /** `way` is the one wanted; the answer says which one can be used. `origin` is our site's. */
  open(file: {
    name: string;
    mime: string;
    bytes: number;
    origin: string;
    way?: Way;
  }): Promise<{ ref: string; uploadRef: string; way: Way }>;
  /** Asked at the start and after any error: what the service holds, and what is still to send. */
  next(upload: Upload): Promise<Plan>;
  /** Relay only: passes one piece on. Returns the bytes the service holds. */
  append(upload: Upload, from: number, data: Uint8Array): Promise<{ received: number }>;
  /** Closes the upload and says what really arrived. Repeating it gives the same answer. */
  finish(upload: Upload): Promise<{ bytes: number; version?: string }>;
  abort(upload: Upload): Promise<void>;
  /** A small file sent whole by the server (previews, the check). */
  put(name: string, mime: string, data: Uint8Array): Promise<{ ref: string; version?: string }>;
  /** The service's answer (200 or 206), body not yet read. `range` is a `Range` header value. */
  read(ref: string, range?: string): Promise<Response>;
  /** A signed address for the browser; null when the service has none (Drive). */
  viewUrl(ref: string, options?: ViewOptions): Promise<string | null>;
  /**
   * For "Scarica tutto": the browser reads the original itself, with `fetch(url, { headers })`. S3: a signed
   * address of one hour. Drive: the headers carry a key of at most one hour that can also delete and share the
   * app's files — only to who can write, never logged, stored or put in an error, never revoked (dropped).
   */
  directRead(ref: string): Promise<DirectRead>;
  remove(ref: string, version?: string): Promise<"done" | "gone">;
  /** `limit` null = no limit known. */
  space(): Promise<{ limit: number | null; used: number }>;
};

export type DirectRead = { url: string; headers?: Record<string, string> };

export type ViewOptions = { expiresSeconds?: number; downloadName?: string; mime?: string };

/** `fetch` and the clock are injected: tests divert to the stand-in, production passes nothing. */
export type StorageDeps = { fetch?: typeof fetch; now?: () => Date };

export type DriveSecret = { clientId: string; clientSecret: string; refreshToken: string };
export type DriveConfig = { folderId: string };
export type S3Secret = { keyId: string; key: string };
export type S3Config = { endpoint: string; region: string; bucket: string };
