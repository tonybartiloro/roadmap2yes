/**
 * What the guest's page and our server say to each other (FEAT-2026-035, plan "Endpoints"). Types and fixed
 * values only: safe to import anywhere, client components included. No name of a service ever appears here.
 *
 * Addresses, all under `/foto/dati/`, same origin only:
 *   POST carico                      JSON `CaricoRequest` -> `CaricoResponse<op>` (HTTP 200; 400 bad body, 403 origin)
 *   PUT  pezzo/{ticket}?da={offset}  relay: the bytes of one `Send` (the url arrives ready in `Send.url`)
 *   PUT  anteprima/{ticket}/{s|m}    a JPEG of at most `PREVIEW_MAX_BYTES`, no metadata; optional query
 *                                    `w`, `h` (pixels), `d` (milliseconds), `c` (codec)
 *   GET  m/{ticket}.jpg              a preview (the url arrives ready)
 *   GET  o/{ticket}[?scarica=1]      an original (couple only)
 */

/** The httpOnly cookie that tells one phone from another (`Path=/foto`). */
export const DEVICE_COOKIE = "r2y-foto";
/** Largest piece of the relay way (a request body of our server). */
export const PIECE_MAX_BYTES = 4 * 1024 * 1024;
export const PREVIEW_MAX_BYTES = 600_000;
/** Previews made by the phone: longest side in pixels. */
export const PREVIEW_PIXELS = { s: 400, m: 1600 } as const;
/** The fingerprint is SHA-256 (64 hex) of: size in decimal, then the first and the last MB of the file. */
export const FINGERPRINT_SLICE_BYTES = 1_000_000;

export type PageState = "not_open" | "open" | "stopped" | "closed" | "unavailable";
export type MediaKind = "photo" | "video";
export type PreviewSize = "s" | "m";

export type OwnFile = {
  id: string;
  kind: MediaKind;
  state: "uploading" | "ready";
  bytes: number;
  /** ISO instant. */
  at: string;
  fingerprint: string;
  /** Ready addresses, null = no preview. */
  preview: string | null;
  large: string | null;
};

export type Me = {
  name: string;
  blocked: boolean;
  /** True once "Ho capito" was given. */
  notice: boolean;
  spaceLeft: number;
  /** Newest first. */
  files: OwnFile[];
};

export type PhotoPage = {
  trial: boolean;
  state: PageState;
  /** "YYYY-MM-DD", Rome days; null without a wedding date. */
  opensOn: string | null;
  closesOn: string | null;
  couple: [string | null, string | null];
  date: string | null;
  themeId: string | null;
  style: string | null;
  palette: number | null;
  allowVideos: boolean;
  maxPhotoBytes: number;
  maxVideoBytes: number;
  maxGuestBytes: number;
  /** The lower of the guest's and the total allowance. */
  spaceLeft: number;
  /** The collection is full (the couple's total): nothing to ask the guest to delete. */
  full: boolean;
  /** Null until this phone gave a name. */
  me: Me | null;
};

export type PageResult =
  { state: "ok"; page: PhotoPage } | { state: "neutral" } | { state: "retry" };

// ------------------------------------------------------------------------------------------ carico

export type FileToSend = {
  kind: MediaKind;
  /** As the phone says it (`image/jpeg`, `video/quicktime`...): the server reads the real one at the end. */
  mime: string;
  bytes: number;
  fingerprint: string;
};

export type CaricoRequest =
  | { op: "identify"; token: string; name: string; notice: boolean }
  | { op: "start"; token: string; file: FileToSend }
  /**
   * What is still to send: after any error, or when the addresses are old. `refused` = the service answered an
   * HTTP error to the last `Send` (not a lost network): the server may change way or service.
   */
  | { op: "next"; token: string; id: string; refused?: boolean }
  | { op: "finish"; token: string; id: string }
  /** Every few minutes while pieces go straight to a service: the reserved space stays this file's. */
  | { op: "alive"; token: string; id: string }
  /** `cancel` and `delete` do the same: the file of this phone goes. Repeating it is not an error. */
  | { op: "cancel"; token: string; id: string }
  | { op: "delete"; token: string; id: string };

/**
 * One piece: `PUT url` with exactly `headers` and bytes `from` (included) to `to` (excluded) of the file.
 * Any 2xx or 308 = the piece went; then go on, and after the last one ask `finish`.
 */
export type Send = { from: number; to: number; url: string; headers: Record<string, string> };

export type UploadPlan = {
  sends: Send[];
  /** How many of `sends` may go together. */
  parallel: number;
  /** Bytes the service already holds. */
  received: number;
  /** Where to PUT the previews, and which ones the server already has (false = send, again after a change). */
  previewUrls: Record<PreviewSize, string>;
  stored: Record<PreviewSize, boolean>;
};

export type Reason =
  | "link" // the address does not work (any more)
  | "bad_name"
  | "notice_needed"
  | "busy"
  | "no_name"
  | "blocked"
  | "not_open"
  | "stopped"
  | "closed"
  | "not_media"
  | "videos_off"
  | "too_big" // with maxBytes
  | "too_many"
  | "no_space" // with spaceLeft
  | "unavailable" // no service can take it now
  | "size" // what arrived is not the declared size
  | "incomplete" // finish: not all there yet, ask `next`
  | "gone" // this upload no longer exists: `start` the file again
  | "bad_request"
  | "retry"; // our side, try again later

export type Refusal = { ok: false; reason: Reason; maxBytes?: number; spaceLeft?: number };

export type IdentifyResponse = { ok: true; name: string; blocked: boolean } | Refusal;
export type StartResponse =
  | { ok: true; action: "send"; id: string; plan: UploadPlan }
  | { ok: true; action: "duplicate"; id: string }
  | Refusal;
export type NextResponse = { ok: true; plan: UploadPlan } | Refusal;
export type FinishResponse = { ok: true; id: string } | Refusal;
export type RemoveResponse = { ok: true } | Refusal;
export type AliveResponse = { ok: true } | Refusal;

export type CaricoResponse<Op extends CaricoRequest["op"] = CaricoRequest["op"]> = {
  identify: IdentifyResponse;
  start: StartResponse;
  next: NextResponse;
  finish: FinishResponse;
  alive: AliveResponse;
  cancel: RemoveResponse;
  delete: RemoveResponse;
}[Op];

/** Answer of `pezzo`: the bytes the service holds. Of `anteprima`: `{ ok: true }`. */
export type PieceResponse = { ok: true; received: number } | Refusal;
export type PreviewResponse = { ok: true } | Refusal;
