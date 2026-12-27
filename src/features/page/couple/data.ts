/**
 * Reads and writes of the couple's page (FEAT-2026-039). USER'S client only (RLS and the database
 * functions decide); nothing here imports Next.js. No text, point or photo is ever logged.
 */
import {
  PAGE_LIMITS,
  pickColours,
  pickMap,
  type ImageSize,
  type ImageSlot,
  type PagePart,
} from "@/domain/page/contract";
import type { MapPoint } from "@/domain/page/map/frame";
import { cleanJpeg } from "@/domain/photos";
import { conflictResult, GENERIC_ERROR } from "@/features/guests/data";
import { chosenDateAndPlace, readDateAndPlace } from "@/features/invites/data";
import { drawMap, searchPlace, type MapTake } from "@/features/page/map/services";
import { loadProgrammeEntry } from "@/features/programme/data";
import { readMapConfig, type Env } from "@/lib/app-config";
import type { Json, Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import type {
  ActionResult,
  Db,
  PageData,
  PageLoad,
  PartView,
  PhotoView,
  VersionedResult,
} from "./types";

export const PAGE_MESSAGES = {
  forbidden: "Non potete modificare la pagina.",
  nothing_to_show: "Prima scrivete qualcosa, poi accendete.",
  invalid_field: "C'è un carattere o un valore che non va: controllate il testo.",
  bad_photo: "Questa foto non si può salvare. Provatene un'altra.",
} as const;

/** The database has no wedding page yet (release in progress). */
const NOT_MIGRATED = new Set(["42P01", "PGRST205", "PGRST202"]);

type DbError = { code?: string; message?: string; details?: string } | null | undefined;
type PartRow = Tables<"wedding_page_parts">;

const EMPTY_PART: PartView = {
  version: 0,
  visible: false,
  body: null,
  note: null,
  lat: null,
  lon: null,
  map: null,
  colours: [],
  confirmed: true,
};

function partOf(row: PartRow): PartView {
  return {
    version: row.version,
    visible: row.visible,
    body: row.body,
    note: row.note,
    lat: row.lat === null ? null : Number(row.lat),
    lon: row.lon === null ? null : Number(row.lon),
    map: pickMap(row.map),
    colours: pickColours(row.colours),
    confirmed: row.place_confirmed !== false,
  };
}

async function canWriteGuests(db: Db, weddingId: string): Promise<boolean> {
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: weddingId,
    p_area: "guests",
    p_action: "write",
  });
  return allowed.data === true;
}

/** The other sections only dress the list with their state: unreadable = no row. */
async function otherSections(
  db: Db,
): Promise<Pick<PageData, "programme" | "gifts" | "guestPhotos">> {
  const [programme, giftSettings, giftItems, photos] = await Promise.all([
    loadProgrammeEntry(db),
    db.from("gift_settings").select("visible").maybeSingle(),
    db.from("gift_items").select("id", { count: "exact", head: true }).is("deleted_at", null),
    db.from("photo_settings").select("enabled, stopped").maybeSingle(),
  ]);
  return {
    programme: programme ? { visible: programme.visible, count: programme.count } : null,
    gifts:
      giftSettings.error || giftItems.error
        ? null
        : { visible: giftSettings.data?.visible !== false, count: giftItems.count ?? 0 },
    guestPhotos: photos.error
      ? null
      : { on: Boolean(photos.data?.enabled && !photos.data.stopped) },
  };
}

async function chosenLocation(db: Db): Promise<PageData["location"]> {
  try {
    const decisions = await chosenDateAndPlace(db);
    if (decisions.error) return null;
    const { location } = await readDateAndPlace(db, decisions.data ?? []);
    const id = decisions.data?.find((one) => one.key === "location")?.chosen_option_id;
    return location && id ? { id, name: location.title, comune: location.comune } : null;
  } catch {
    return null;
  }
}

/** Everything the page needs. Never throws. */
export async function loadPage(db: Db, env: Env = process.env): Promise<PageLoad> {
  try {
    const [parts, images, wedding] = await Promise.all([
      db.from("wedding_page_parts").select("*, place_confirmed"),
      db.from("wedding_page_images").select("slot, version, stamp, width, height, updated_at"),
      db.from("weddings").select("id").limit(1).maybeSingle(),
    ]);
    for (const error of [parts.error, images.error]) {
      if (error?.code && NOT_MIGRATED.has(error.code)) return { status: "off" };
    }
    if (parts.error || images.error || wedding.error || !wedding.data) return { status: "error" };
    const [canWrite, location, others] = await Promise.all([
      canWriteGuests(db, wedding.data.id),
      chosenLocation(db),
      otherSections(db),
    ]);
    const part = (name: PagePart) => {
      const row = (parts.data as PartRow[]).find((one) => one.part === name);
      return row ? partOf(row) : { ...EMPTY_PART };
    };
    const photo = (slot: ImageSlot): PhotoView | null => {
      const row = images.data.find((one) => one.slot === slot);
      return row
        ? {
            version: row.version,
            stamp: row.stamp,
            width: row.width,
            height: row.height,
            updatedAt: row.updated_at,
          }
        : null;
    };
    const config = readMapConfig(env);
    return {
      status: "ready",
      parts: {
        cover: part("cover"),
        place: part("place"),
        story: part("story"),
        dress: part("dress"),
      },
      photos: { cover: photo("cover"), story: photo("story") },
      canWrite,
      location,
      searchOn: config.geocoderUrl !== null,
      tilesOn: config.tilesUrl !== null,
      ...others,
    };
  } catch {
    return { status: "error" };
  }
}

function fail(code: string, message: string): ActionResult<never> {
  return { ok: false, code, message };
}

function mapError(error: DbError): ActionResult<never> {
  const kind = classifyDbError(error);
  if (kind === "paused") return fail("unreachable", "L'app è in pausa: riprova più tardi.");
  if (kind === "unreachable") {
    return fail(
      "unreachable",
      "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.",
    );
  }
  if (error?.code === "42501") return fail("forbidden", PAGE_MESSAGES.forbidden);
  const code = (error?.message ?? "").trim();
  if (code === "nothing_to_show" || code === "invalid_field") {
    return fail(code, PAGE_MESSAGES[code]);
  }
  return fail("unknown", GENERIC_ERROR);
}

const isConflict = (error: DbError) => (error?.message ?? "").trim() === "changed_elsewhere";

/** The stored part under the keys of the conflict dialog: only the fields of that form. */
function partFields(part: PagePart, row: PartRow): Record<string, unknown> {
  const view = partOf(row);
  if (part === "place") {
    const point = view.lat === null || view.lon === null ? null : { lat: view.lat, lon: view.lon };
    return { address: view.body, note: view.note, point, version: view.version };
  }
  if (part === "dress") {
    return { body: view.body, colours: view.colours, version: view.version };
  }
  return { body: view.body, version: view.version };
}

/** One versioned save of a part: a conflict never overwrites. */
async function savePart(
  db: Db,
  userId: string,
  part: PagePart,
  version: number,
  fields: { [key: string]: Json },
): Promise<VersionedResult> {
  try {
    const saved = await db.rpc("wedding_page_save", {
      p_part: part,
      p_expected_version: version,
      p_fields: fields,
    });
    if (!saved.error) {
      return { ok: true, data: saved.data as { version: number; visible: boolean } };
    }
    if (!isConflict(saved.error)) return mapError(saved.error);
    const current = await db
      .from("wedding_page_parts")
      .select("*, place_confirmed")
      .eq("part", part)
      .maybeSingle();
    if (current.error) return mapError(current.error);
    // the version is the one sent: it is the chosen location that moved, not the partner's text
    if (part === "place" && (current.data?.version ?? 0) === version) {
      return { ok: false, code: "location_changed", message: LOCATION_CHANGED };
    }
    return await conflictResult(
      db,
      userId,
      current.data ? partFields(part, current.data) : { version: 0 },
      current.data?.updated_by ?? null,
      current.data?.updated_at ?? null,
    );
  } catch (error) {
    return mapError(error as DbError);
  }
}

/** The database's limit on the map services, as `drawMap` and `searchPlace` ask it. */
export function mapTake(db: Db, kind: "search" | "draw"): MapTake {
  return async () => {
    const taken = await db.rpc("map_take", { p_kind: kind });
    if (taken.error) throw new Error("map_take");
    const answer = taken.data as { ok: boolean; wait_ms?: number };
    return answer.ok ? { ok: true, wait_ms: answer.wait_ms ?? 0 } : { ok: false };
  };
}

export async function search(db: Db, text: string, env?: Env) {
  return searchPlace(text, { take: mapTake(db, "search"), ...(env ? { env } : {}) });
}

export async function draw(db: Db, point: MapPoint, env?: Env) {
  return drawMap(point, { take: mapTake(db, "draw"), ...(env ? { env } : {}) });
}

export type PlaceInput = {
  version: number;
  address: string | null;
  note: string | null;
  point: MapPoint | null;
  /** The chosen location the form showed; the database refuses to confirm any other. */
  location: string | null;
};

export const LOCATION_CHANGED =
  "Il luogo scelto in Data e location è appena cambiato: controllate indirizzo e punto, poi salvate di nuovo.";

export type PlaceResult =
  | Exclude<VersionedResult, { ok: true }>
  | { ok: true; data: { version: number; visible?: boolean; map: PartView["map"] } };

const six = (value: number) => Math.round(value * 1e6) / 1e6;

/**
 * The place. The drawing is made here, never taken from the browser, and only when the point is new
 * or still has none; it is centred on the point, so no name is under the pin.
 */
export async function savePlace(
  db: Db,
  userId: string,
  input: PlaceInput,
  env?: Env,
): Promise<PlaceResult> {
  const point = input.point ? { lat: six(input.point.lat), lon: six(input.point.lon) } : null;
  const fields: { [key: string]: Json } = {
    body: input.address,
    note: input.note,
    lat: point?.lat ?? null,
    lon: point?.lon ?? null,
    location: input.location,
  };
  let map: PartView["map"] = null;
  if (point) {
    const before = await db
      .from("wedding_page_parts")
      .select("version, lat, lon, map")
      .eq("part", "place")
      .maybeSingle();
    if (before.error) return mapError(before.error) as PlaceResult;
    const stored = before.data;
    const kept =
      stored && Number(stored.lat) === point.lat && Number(stored.lon) === point.lon
        ? pickMap(stored.map)
        : null;
    // a stale form ends in the conflict dialog: no drawing (and no `map_take`) for it
    const stale = (stored?.version ?? 0) !== input.version;
    map = kept ?? (stale ? null : await draw(db, point, env));
    // a drawing that is there stays as it is; a failed one leaves none, never an old one
    if (!kept) fields["map"] = map;
  }
  const saved = await savePart(db, userId, "place", input.version, fields);
  return saved.ok ? { ok: true, data: { ...saved.data, map } } : saved;
}

export function saveStory(
  db: Db,
  userId: string,
  input: { version: number; body: string | null },
): Promise<VersionedResult> {
  return savePart(db, userId, "story", input.version, { body: input.body });
}

export function saveDress(
  db: Db,
  userId: string,
  input: { version: number; body: string | null; colours: { name: string; hex: string }[] },
): Promise<VersionedResult> {
  return savePart(db, userId, "dress", input.version, {
    body: input.body,
    colours: input.colours,
  });
}

export async function showPart(
  db: Db,
  part: PagePart,
  visible: boolean,
): Promise<ActionResult<{ visible: boolean }>> {
  try {
    const done = await db.rpc("wedding_page_show", { p_part: part, p_visible: visible });
    return done.error ? mapError(done.error) : { ok: true, data: { visible } };
  } catch (error) {
    return mapError(error as DbError);
  }
}

/** Width and height from the frame header of a JPEG, or null. */
export function jpegSize(data: Uint8Array): { width: number; height: number } | null {
  let at = 2;
  while (at + 9 < data.length && data[at] === 0xff) {
    const marker = data[at + 1]!;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // SOF0..SOF15, but not the tables that share the range
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = (data[at + 5]! << 8) | data[at + 6]!;
      const width = (data[at + 7]! << 8) | data[at + 8]!;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (marker === 0xda) return null;
    at += 2 + ((data[at + 2]! << 8) | data[at + 3]!);
  }
  return null;
}

/** The photo conflict: nothing to compare but which one is there. */
async function photoConflict(db: Db, userId: string, slot: ImageSlot): Promise<VersionedResult> {
  const current = await db
    .from("wedding_page_images")
    .select("version, updated_at, updated_by")
    .eq("slot", slot)
    .maybeSingle();
  if (current.error) return mapError(current.error);
  return conflictResult(
    db,
    userId,
    current.data
      ? { version: current.data.version, photo: "un'altra foto" }
      : { version: 0, photo: "nessuna foto" },
    current.data?.updated_by ?? null,
    current.data?.updated_at ?? null,
  );
}

export type PhotoResult = Exclude<VersionedResult, { ok: true }> | { ok: true; data: PhotoView };

/** Both sizes are checked here again: a whole JPEG, no metadata (so no position), within limits. */
export async function savePhoto(
  db: Db,
  userId: string,
  input: { slot: ImageSlot; version: number; large: Uint8Array; small: Uint8Array },
): Promise<PhotoResult> {
  const { slot, version, large, small } = input;
  const size = jpegSize(large);
  if (
    !size ||
    size.width > 2000 ||
    size.height > 2000 ||
    large.length > PAGE_LIMITS.largeBytes ||
    small.length > PAGE_LIMITS.smallBytes ||
    !cleanJpeg(large) ||
    !cleanJpeg(small)
  ) {
    return { ok: false, code: "invalid", message: PAGE_MESSAGES.bad_photo };
  }
  try {
    const saved = await db.rpc("wedding_page_image_save", {
      p_slot: slot,
      p_expected_version: version,
      p_large: Buffer.from(large).toString("base64"),
      p_small: Buffer.from(small).toString("base64"),
      p_width: size.width,
      p_height: size.height,
    });
    if (saved.error) {
      if (!isConflict(saved.error)) return mapError(saved.error) as PhotoResult;
      return (await photoConflict(db, userId, slot)) as PhotoResult;
    }
    const data = saved.data as { version: number; stamp: string };
    return {
      ok: true,
      data: {
        version: data.version,
        stamp: data.stamp,
        ...size,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    return mapError(error as DbError) as PhotoResult;
  }
}

export async function removePhoto(
  db: Db,
  userId: string,
  input: { slot: ImageSlot; version: number },
): Promise<VersionedResult> {
  try {
    const done = await db.rpc("wedding_page_image_remove", {
      p_slot: input.slot,
      p_expected_version: input.version,
    });
    if (done.error) {
      return isConflict(done.error)
        ? await photoConflict(db, userId, input.slot)
        : mapError(done.error);
    }
    return { ok: true, data: { version: 0 } };
  } catch (error) {
    return mapError(error as DbError);
  }
}

/** The couple's own photo, or null. */
export async function readPhoto(
  db: Db,
  slot: ImageSlot,
  size: ImageSize,
  stamp: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const read = await db.rpc("wedding_page_image_read", {
    p_slot: slot,
    p_size: size,
    p_stamp: stamp,
  });
  return read.error || !read.data ? null : new Uint8Array(Buffer.from(read.data, "base64"));
}
