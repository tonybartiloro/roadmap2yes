import "server-only";
import { StorageError, type StorageWord } from "./errors";
import { accessToken, forgetToken } from "./drive-auth";
import { CALL_MS, DATA_MS, json, object, send, string, text, type Call, type Json } from "./http";
import type { DriveConfig, DriveSecret, Send, Storage, StorageDeps, Upload, Way } from "./types";

const API = "https://www.googleapis.com";
/** Both are multiples of 256 KiB, as Drive requires; the relay one fits a request body of our server. */
export const DRIVE_CHUNK_BYTES: Record<Way, number> = {
  direct: 5 * 1024 * 1024,
  relay: 4 * 1024 * 1024,
};
export const DRIVE_FOLDER_NAME = "Foto e video degli ospiti (roadmap2yes)";
const FOLDER_MIME = "application/vnd.google-apps.folder";

const WORDS: Record<string, StorageWord> = {
  accessNotConfigured: "API-SPENTA",
  SERVICE_DISABLED: "API-SPENTA",
  storageQuotaExceeded: "PIENO",
  rateLimitExceeded: "LIMITE",
  userRateLimitExceeded: "LIMITE",
  dailyLimitExceeded: "LIMITE",
  quotaExceeded: "LIMITE",
  insufficientPermissions: "PERMESSO",
  insufficientFilePermissions: "PERMESSO",
  appNotAuthorizedToFile: "PERMESSO",
  authError: "RICOLLEGA",
  notFound: "NON-TROVATO",
};

async function failure(response: Response, step?: number): Promise<StorageError> {
  const error = object((await json("drive", response)).error);
  const reasons = [
    ...(Array.isArray(error.errors) ? error.errors : []),
    ...(Array.isArray(error.details) ? error.details : []),
  ]
    .map((e) => string(object(e).reason))
    .filter((r) => Object.hasOwn(WORDS, r));
  return new StorageError(
    "drive",
    reasons[0] ? WORDS[reasons[0]] : undefined,
    response.status,
    step,
  );
}

/** An authorised call; a refused access token is thrown away and asked again once. */
async function authorised(
  secret: DriveSecret,
  deps: StorageDeps,
  url: string,
  call: Call = {},
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const token = await accessToken(secret, deps);
    const response = await send("drive", deps, url, {
      ...call,
      headers: { ...call.headers, authorization: `Bearer ${token}` },
    });
    if (response.status !== 401 || attempt > 0) return response;
    await text("drive", response);
    forgetToken(secret);
  }
}

/**
 * The folder of a previous connection (same Google project) or a new one, and who the account is. Throws with
 * the step of the check: 2 (API not enabled) or 3 (folder).
 */
export async function setUpDrive(
  secret: DriveSecret,
  deps: StorageDeps = {},
): Promise<{ config: DriveConfig; secret: DriveSecret; account: string }> {
  const about = await authorised(secret, deps, `${API}/drive/v3/about?fields=user(permissionId)`);
  if (!about.ok) throw await failure(about, 2);
  const permissionId = string(object((await json("drive", about)).user).permissionId);
  if (!permissionId) throw new StorageError("drive", "RISPOSTA", about.status, 2);

  const q = `mimeType='${FOLDER_MIME}' and name='${DRIVE_FOLDER_NAME.replace(/'/g, "\\'")}' and trashed=false`;
  const found = await authorised(
    secret,
    deps,
    `${API}/drive/v3/files?${new URLSearchParams({ q, fields: "files(id)", orderBy: "createdTime" })}`,
  );
  if (!found.ok) throw await failure(found, 3);
  const files = (await json("drive", found)).files;
  let folderId = string(object(Array.isArray(files) ? files[0] : null).id);
  if (!folderId) {
    const created = await authorised(secret, deps, `${API}/drive/v3/files?fields=id`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: DRIVE_FOLDER_NAME, mimeType: FOLDER_MIME }),
    });
    if (!created.ok) throw await failure(created, 3);
    folderId = string((await json("drive", created)).id);
  }
  if (!folderId) throw new StorageError("drive", "RISPOSTA", undefined, 3);
  // The Google project number is the first part of the client id: `drive.file` sees files per project.
  return {
    config: { folderId },
    secret,
    account: `drive:${permissionId}:${secret.clientId.split("-")[0]}`,
  };
}

export function driveStorage(
  { config, secret }: { config: DriveConfig; secret: DriveSecret },
  deps: StorageDeps = {},
): Storage {
  const fileUrl = (ref: string, query = "") =>
    `${API}/drive/v3/files/${encodeURIComponent(ref)}${query}`;

  /** The session address is the right to write: only ever followed on Google's own hosts. */
  function session(url: string): URL {
    let parsed: URL | null = null;
    try {
      parsed = new URL(url);
    } catch {}
    if (!parsed || parsed.protocol !== "https:" || !parsed.hostname.endsWith(".googleapis.com")) {
      throw new StorageError("drive", "INDIRIZZO");
    }
    return parsed;
  }

  /** What Google holds of a session: a status query without data, or one piece. */
  async function toSession(
    upload: Upload,
    contentRange: string,
    data?: Uint8Array,
  ): Promise<number> {
    session(upload.uploadRef);
    const response = await send("drive", deps, upload.uploadRef, {
      method: "PUT",
      headers: { "content-range": contentRange },
      body: data ?? new Uint8Array(0),
      timeout: data ? DATA_MS : CALL_MS,
    });
    if (response.status === 308) {
      await text("drive", response);
      const last = response.headers.get("range")?.match(/-(\d+)$/)?.[1];
      return last === undefined ? 0 : Number(last) + 1;
    }
    if (response.status === 200 || response.status === 201) {
      await text("drive", response);
      return upload.bytes;
    }
    if (response.status === 404 || response.status === 410)
      throw new StorageError("drive", "SESSIONE", response.status);
    throw await failure(response);
  }

  /** Size of the finished file, or null while it does not exist. */
  async function size(ref: string): Promise<number | null> {
    const response = await authorised(secret, deps, fileUrl(ref, "?fields=size,trashed"));
    if (response.status === 404) return null;
    if (!response.ok) throw await failure(response);
    const body: Json = await json("drive", response);
    return body.trashed === true ? null : Number(body.size ?? 0);
  }

  async function remove(ref: string): Promise<"done" | "gone"> {
    const response = await authorised(secret, deps, fileUrl(ref), { method: "DELETE" });
    if (response.status === 404) return "gone";
    if (!response.ok) throw await failure(response);
    return "done";
  }

  const storage: Storage = {
    async open({ name, mime, bytes, origin, way = "direct" }) {
      // The id first: a retry never makes a second file.
      const ids = await authorised(
        secret,
        deps,
        `${API}/drive/v3/files/generateIds?count=1&space=drive`,
      );
      if (!ids.ok) throw await failure(ids);
      const list = (await json("drive", ids)).ids;
      const ref = string(Array.isArray(list) ? list[0] : "");
      if (!ref) throw new StorageError("drive", "RISPOSTA", ids.status);
      const opened = await authorised(
        secret,
        deps,
        `${API}/upload/drive/v3/files?uploadType=resumable&fields=id`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json; charset=UTF-8",
            "x-upload-content-type": mime,
            "x-upload-content-length": String(bytes),
            // Without it the session does not answer the browser with CORS headers.
            origin,
          },
          body: JSON.stringify({ id: ref, name, mimeType: mime, parents: [config.folderId] }),
        },
      );
      if (!opened.ok) throw await failure(opened);
      await text("drive", opened);
      const uploadRef = opened.headers.get("location");
      if (!uploadRef) throw new StorageError("drive", "RISPOSTA", opened.status);
      // The pages' policy lets the browser reach www.googleapis.com only.
      const usable: Way = session(uploadRef).hostname === "www.googleapis.com" ? way : "relay";
      return { ref, uploadRef, way: usable };
    },

    async next(upload) {
      let received: number;
      try {
        received = await toSession(upload, `bytes */${upload.bytes}`);
      } catch (error) {
        // A finished file may outlive its session.
        if (!(error instanceof StorageError && error.word === "SESSIONE")) throw error;
        if ((await size(upload.ref)) === null) throw error;
        received = upload.bytes;
      }
      const sends: Send[] = [];
      const chunk = DRIVE_CHUNK_BYTES[upload.way];
      for (let from = received; from < upload.bytes; from += chunk) {
        const to = Math.min(from + chunk, upload.bytes);
        sends.push(
          upload.way === "relay"
            ? { from, to, url: "", headers: {} }
            : {
                from,
                to,
                url: upload.uploadRef,
                headers: { "content-range": `bytes ${from}-${to - 1}/${upload.bytes}` },
              },
        );
      }
      return { sends, parallel: 1, received };
    },

    async append(upload, from, data) {
      const to = from + data.length;
      const whole = data.length === DRIVE_CHUNK_BYTES.relay;
      // Only the pieces we asked for: full ones, or the one that ends the file.
      if (
        from < 0 ||
        data.length === 0 ||
        data.length > DRIVE_CHUNK_BYTES.relay ||
        to > upload.bytes ||
        (!whole && to !== upload.bytes)
      ) {
        throw new StorageError("drive", "DIMENSIONE");
      }
      return { received: await toSession(upload, `bytes ${from}-${to - 1}/${upload.bytes}`, data) };
    },

    async finish(upload) {
      const bytes = await size(upload.ref);
      if (bytes === null) throw new StorageError("drive", "INCOMPLETO");
      return { bytes };
    },

    async abort(upload) {
      // Cancelling a session is not in Drive's documentation: tried, and its answer ignored.
      try {
        session(upload.uploadRef);
        await text("drive", await send("drive", deps, upload.uploadRef, { method: "DELETE" }));
      } catch {}
      await remove(upload.ref);
    },

    async put(name, mime, data) {
      const opened = await storage.open({
        name,
        mime,
        bytes: data.length,
        origin: API,
        way: "relay",
      });
      const upload: Upload = {
        ref: opened.ref,
        uploadRef: opened.uploadRef,
        bytes: data.length,
        way: "relay",
      };
      const received = await toSession(upload, `bytes 0-${data.length - 1}/${data.length}`, data);
      if (received !== data.length) throw new StorageError("drive", "INCOMPLETO");
      return { ref: opened.ref };
    },

    async read(ref, range) {
      const response = await authorised(secret, deps, fileUrl(ref, "?alt=media"), {
        headers: range ? { range } : {},
      });
      if (!response.ok) throw await failure(response);
      return response;
    },

    async viewUrl() {
      return null;
    },

    async directRead(ref) {
      const token = await accessToken(secret, deps);
      return { url: fileUrl(ref, "?alt=media"), headers: { authorization: `Bearer ${token}` } };
    },

    remove,

    async space() {
      const response = await authorised(secret, deps, `${API}/drive/v3/about?fields=storageQuota`);
      if (!response.ok) throw await failure(response);
      const quota = object((await json("drive", response)).storageQuota);
      // `limit` is absent for unlimited accounts.
      return {
        limit: quota.limit === undefined ? null : Number(quota.limit),
        used: Number(quota.usage ?? 0),
      };
    },
  };
  return storage;
}
