import "server-only";
import { previewUrl, originalUrl } from "@/features/photos/tickets";
import { photoUrl } from "@/features/photos/tokens";
import { MB, numberedNames } from "@/domain/photos";
import { todayInRome, addDays } from "@/lib/dates/plain-date";
import { allPages, chunk } from "@/lib/supabase/all-pages";
import type { createClient } from "@/lib/supabase/server";
import { isFullCode, sightOf, type PhotosQuery, type Sight } from "./model";

type Db = Awaited<ReturnType<typeof createClient>>;

/** The database behind the code (the tables of this feature are not there yet). */
export const MISSING = new Set(["PGRST202", "PGRST205", "42P01", "42883"]);

/** The tab exists only where the database has the photos. */
export async function hasPhotos(db: Db): Promise<boolean> {
  const { error } = await db.from("photo_settings").select("id").limit(1);
  return !error;
}

export type PhotoItem = {
  id: string;
  kind: "photo" | "video";
  state: "ready" | "hidden" | "reported" | "deleting";
  trial: boolean;
  name: string;
  uploaderId: string;
  /** ISO instant. */
  at: string;
  bytes: number;
  durationMs: number | null;
  thumb: string | null;
  large: string | null;
  open: string;
  download: string;
  /** Its space does not answer. */
  unreachable: boolean;
  /** `null` on a database without release 2: no new command (plan, "Old schema"). */
  sight: Sight | null;
};

export type Person = {
  id: string;
  /** As shown: "Anna (2)". */
  name: string;
  /** As typed, for "Correggi il nome". */
  typed: string;
  from: "qr" | "link";
  blocked: boolean;
  files: number;
  /** Uploads not finished that hold space now. */
  sending: number;
};

export type PhotosData =
  | { kind: "unavailable" }
  | {
      kind: "ok";
      canWrite: boolean;
      /** No space connected and no file: only the invitation to set it up. */
      first: boolean;
      connected: boolean;
      /** Files of a disconnected space: still there, not shown. */
      left: number;
      version: number | null;
      enabled: boolean;
      stopped: boolean;
      usable: boolean;
      opensOn: string | null;
      closesOn: string | null;
      today: string;
      qr: { id: string; url: string } | null;
      counts: {
        photos: number;
        videos: number;
        trial: number;
        /** All that wait to be taken off, and of those the ones of a connected space. */
        deleting: number;
        retrying: number;
        people: number;
        /** Files that wait for a decision of the couple, trials too. */
        decide: number;
      };
      /** The database knows "Nascondi" and "Mostra" (release 2). */
      moderation: boolean;
      space: { used: number; left: number | null };
      people: Person[];
      items: PhotoItem[];
      /** How many match the filters. */
      total: number;
      look: { style: string | null; palette: number | null; date: string | null };
    };

type Overview = {
  usable: boolean;
  window: { opens_on: string | null; closes_on: string | null } | null;
  services: {
    id: string;
    state: "on" | "paused" | "off";
    files: number;
    bytes: number;
    room: number | null;
  }[];
  uploaders: {
    id: string;
    from: "qr" | "link";
    files: number;
    sending: number;
    blocked: boolean;
    trial: boolean;
  }[];
};

const SENT = ["ready", "hidden", "reported"];
const COLUMNS =
  "id, uploader_id, service_id, state, trial, kind, real_bytes, declared_bytes, created_at, s_ref, m_ref, duration_ms";
/** Added by release 2: a database without them answers `42703`. */
const COLUMNS_2 = `${COLUMNS}, hidden_why, shown_at, to_decide` as const;
const NO_COLUMN = "42703";

type FileRow = {
  id: string;
  uploader_id: string;
  service_id: string;
  state: string;
  trial: boolean;
  kind: string;
  real_bytes: number | null;
  declared_bytes: number;
  created_at: string;
  s_ref: string | null;
  m_ref: string | null;
  duration_ms: number | null;
  hidden_why?: string | null;
  shown_at?: string | null;
  to_decide?: boolean;
};

function qrAddress(id: string) {
  try {
    return { id, url: photoUrl("qr", id) };
  } catch {
    return null;
  }
}

/** The wedding of the QR: the day after uploads open (BR1). */
const weddingDay = (opensOn: string | null) => (opensOn ? addDays(opensOn, 1) : null);

/**
 * Everything the photos page shows, with the partner's own session (RLS). The caller has already checked
 * `guests/read`: the addresses of the files are signed here. Throws on a failed read.
 */
export async function loadPhotos(
  db: Db,
  now: Date,
  query: PhotosQuery,
  canWrite: boolean,
): Promise<PhotosData> {
  const [overview, settings, services, invite] = await Promise.all([
    db.rpc("photo_overview"),
    db
      .from("photo_settings")
      .select("version, enabled, stopped, max_total_mb, qr_id")
      .maybeSingle(),
    db.from("photo_services").select("id, state, failed_code"),
    db.from("invite_settings").select("wedding_style, wedding_palette").maybeSingle(),
  ]);
  for (const read of [overview, settings, services]) {
    if (read.error) {
      if (MISSING.has(read.error.code ?? "")) return { kind: "unavailable" };
      throw read.error;
    }
  }
  const data = overview.data as unknown as Overview;
  const row = settings.data;
  const rows = services.data ?? [];
  const live = rows.filter((s) => s.state !== "off").map((s) => s.id);
  const failed = new Map(rows.map((s) => [s.id, s.failed_code]));

  const count = () =>
    db
      .from("photos")
      .select("id", { count: "exact", head: true })
      .in("service_id", live)
      .in("state", SENT)
      .eq("trial", false);
  const counted = async (
    query_: PromiseLike<{ count: number | null; error: { message: string } | null }>,
  ) => {
    const answer = await query_;
    if (answer.error) throw answer.error;
    return answer.count ?? 0;
  };

  // How many wait for the couple; it also says whether the database has release 2 (not a `head` read:
  // that one answers without the code of the error).
  const toDecide = live.length
    ? await db
        .from("photos")
        .select("id", { count: "exact" })
        .in("service_id", live)
        .in("state", SENT)
        .eq("to_decide", true)
        .limit(1)
    : null;
  if (toDecide?.error && toDecide.error.code !== NO_COLUMN) throw toDecide.error;
  const moderation = toDecide !== null && !toDecide.error;
  const decide = moderation ? (toDecide.count ?? 0) : 0;

  const chosen = () => {
    let select = db
      .from("photos")
      .select(moderation ? COLUMNS_2 : COLUMNS, { count: "exact" })
      .in("service_id", live)
      .in("state", [...SENT, "deleting"])
      // a cancelled upload never arrived: nothing to show while it goes
      .not("finished_at", "is", null);
    if (query.kind === "decide") {
      if (moderation) select = select.eq("to_decide", true).in("state", SENT);
    } else if (query.kind !== "all") select = select.eq("kind", query.kind);
    if (query.person) select = select.eq("uploader_id", query.person);
    // what waits for a decision comes first
    if (moderation) select = select.order("to_decide", { ascending: false });
    return select.order("created_at", { ascending: false }).order("id", { ascending: true });
  };
  const files = async (): Promise<{ rows: FileRow[]; total: number }> => {
    if (live.length === 0) return { rows: [], total: 0 };
    let total = 0;
    const found = await allPages(async (from, to) => {
      if (from >= query.shown) return { data: [], error: null };
      const answer = await chosen().range(from, Math.min(to, query.shown - 1));
      total = answer.count ?? total;
      return { data: answer.data as unknown as FileRow[] | null, error: answer.error };
    });
    return { rows: found, total };
  };

  const [list, photos, videos, trial, deleting, retrying, uploaders] = await Promise.all([
    files(),
    live.length ? counted(count().eq("kind", "photo")) : 0,
    live.length ? counted(count().eq("kind", "video")) : 0,
    live.length
      ? counted(
          db
            .from("photos")
            .select("id", { count: "exact", head: true })
            .in("service_id", live)
            .in("state", SENT)
            .eq("trial", true),
        )
      : 0,
    counted(db.from("photos").select("id", { count: "exact", head: true }).eq("state", "deleting")),
    // of a disconnected space nothing is taken off: not said as "we try again" (REV-11)
    live.length
      ? counted(
          db
            .from("photos")
            .select("id", { count: "exact", head: true })
            .in("service_id", live)
            .eq("state", "deleting"),
        )
      : 0,
    allPages((from, to) =>
      db
        .from("photo_uploaders")
        .select("id, name, guest_id, trial, created_at")
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
  ]);

  // A person of a personal link has no name of their own: it is the one of the list, also from the bin.
  // Deleted for good there is no person left, so no name (BR8).
  const listed = new Map<string, string>();
  for (const ids of chunk(uploaders.flatMap((u) => (u.guest_id ? [u.guest_id] : [])))) {
    const guests = await db.from("guests").select("id, first_name, last_name").in("id", ids);
    if (guests.error) throw guests.error;
    for (const g of guests.data) {
      listed.set(g.id, [g.first_name, g.last_name].filter(Boolean).join(" "));
    }
  }
  const known = new Map(data.uploaders.map((u) => [u.id, u]));
  const written = new Map(
    uploaders.map((u) => {
      const name = u.guest_id ? listed.get(u.guest_id) : u.name;
      return [u.id, known.get(u.id)?.from === "link" && !u.guest_id ? null : (name ?? null)];
    }),
  );
  // BR5: the second "Anna" is "Anna (2)"; a trial name does not count against a real one.
  const shownNames = new Map(
    [false, true].flatMap((isTrial) => [
      ...numberedNames(
        uploaders.flatMap((u) => {
          const name = written.get(u.id);
          return u.trial === isTrial && name ? [{ id: u.id, name }] : [];
        }),
      ),
    ]),
  );
  const names = new Map(uploaders.map((u) => [u.id, shownNames.get(u.id) ?? "Un ospite"]));

  const people: Person[] = uploaders.flatMap((u) => {
    const counted_ = known.get(u.id);
    if (!counted_) return [];
    return [
      {
        id: u.id,
        name: names.get(u.id)!,
        typed: u.name ?? "",
        from: counted_.from,
        blocked: counted_.blocked,
        files: counted_.files,
        sending: counted_.sending,
      },
    ];
  });

  const items: PhotoItem[] = list.rows.map((p) => {
    const code = failed.get(p.service_id);
    const thumb = p.s_ref ? previewUrl(p.id, "s", now) : null;
    return {
      id: p.id,
      kind: p.kind as PhotoItem["kind"],
      state: p.state as PhotoItem["state"],
      trial: p.trial,
      name: names.get(p.uploader_id) ?? "Un ospite",
      uploaderId: p.uploader_id,
      at: p.created_at,
      bytes: p.real_bytes ?? p.declared_bytes,
      durationMs: p.duration_ms,
      thumb,
      large: p.m_ref ? previewUrl(p.id, "m", now) : thumb,
      open: originalUrl(p.id, now),
      download: originalUrl(p.id, now, { download: true }),
      unreachable: Boolean(code) && !isFullCode(code!),
      sight: moderation ? sightOf(p) : null,
    };
  });

  const liveStats = data.services.filter((s) => s.state !== "off");
  const used = liveStats.reduce((sum, s) => sum + s.bytes, 0);
  const rooms = liveStats.filter((s) => s.state === "on" && !failed.get(s.id)).map((s) => s.room);
  let free: number | null =
    rooms.length === 0 || rooms.some((r) => r === null)
      ? null
      : rooms.reduce<number>((sum, r) => sum + r!, 0);
  if (free !== null && row?.max_total_mb) {
    free = Math.min(free, Math.max(0, row.max_total_mb * MB - used));
  }
  const left = data.services.filter((s) => s.state === "off").reduce((sum, s) => sum + s.files, 0);
  const connected = live.length > 0;
  const opensOn = data.window?.opens_on ?? null;

  return {
    kind: "ok",
    canWrite,
    first: !connected && left === 0,
    connected,
    left,
    version: row?.version ?? null,
    enabled: row?.enabled ?? false,
    stopped: row?.stopped ?? false,
    usable: data.usable,
    opensOn,
    closesOn: data.window?.closes_on ?? null,
    today: todayInRome(now),
    qr: row?.qr_id ? qrAddress(row.qr_id) : null,
    counts: {
      photos,
      videos,
      trial,
      deleting,
      retrying,
      people: data.uploaders.filter((u) => !u.trial && u.files > 0).length,
      decide,
    },
    moderation,
    space: { used, left: free },
    people,
    items,
    total: list.total,
    look: {
      style: invite.data?.wedding_style ?? null,
      palette: invite.data?.wedding_palette ?? null,
      date: weddingDay(opensOn),
    },
  };
}
