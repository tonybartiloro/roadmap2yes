import "server-only";
import { photoUrl } from "@/features/photos/tokens";
import type { createClient } from "@/lib/supabase/server";
import type { CheckKind } from "./codes";

type Db = Awaited<ReturnType<typeof createClient>>;

export type ServiceView = {
  kind: CheckKind;
  /** off = not connected. */
  state: "off" | "on" | "paused";
  version: number;
  way: "direct" | "relay";
  /** Connected but refusing: our code. */
  failedCode: string | null;
  /** The last check that did not pass, our code. */
  checkCode: string | null;
  files: number;
  /** Bytes of the space the app may use, and how many are taken. null = no limit known. */
  total: number | null;
  used: number | null;
  /** Files of an account disconnected before: still there, not shown in the app. */
  left: number;
};

export type Address = { url: string; until: string | null };

export type SettingsPage =
  | { kind: "no_access" }
  /** The database is behind the code. */
  | { kind: "unavailable" }
  | {
      kind: "ok";
      canWrite: boolean;
      version: number | null;
      enabled: boolean;
      stopped: boolean;
      allowVideos: boolean;
      maxPhotoMb: number;
      maxVideoMb: number;
      maxGuestMb: number;
      maxTotalMb: number | null;
      opensOn: string | null;
      closesOn: string | null;
      usable: boolean;
      qrId: string | null;
      qr: Address | null;
      trial: Address | null;
      trialFiles: number;
      files: number;
      deleting: number;
      services: ServiceView[];
      /** Who sees the photos (release 2). null = the database is behind the code. */
      viewing: {
        gallery: boolean;
        reviewFirst: boolean;
        driveVideos: boolean;
        guestsUntil: string | null;
      } | null;
      /** Bytes sent in the last 30 days, and the ceiling. null = not known yet by the database. */
      traffic: { total: number; limit: number } | null;
    };

type Overview = {
  usable: boolean;
  window: { opens_on: string | null; closes_on: string | null } | null;
  totals: { files: number; trial_files: number; deleting: number };
  services: {
    kind: string;
    state: "on" | "paused" | "off";
    files: number;
    room: number | null;
  }[];
};

/** What each space keeps free (BR11), and the free plan of the two that do not say their limit. */
const RESERVE: Record<CheckKind, number> = {
  drive: 1_000_000_000,
  r2: 500_000_000,
  b2: 500_000_000,
};
const PLAN: Record<CheckKind, number | null> = {
  drive: null,
  r2: 10_000_000_000,
  b2: 10_000_000_000,
};
const MISSING = new Set(["PGRST202", "PGRST205", "42P01", "42883"]);
const NO_COLUMN = "42703";
const SETTINGS =
  "version, enabled, stopped, allow_videos, max_photo_mb, max_video_mb, max_guest_mb, max_total_mb, qr_id, trial_id, trial_until";
/** Added by release 2: a database without them answers `42703`. */
const SETTINGS_2 = `${SETTINGS}, gallery, drive_videos, review_first, guests_until` as const;

async function readSettings(db: Db) {
  const full = await db.from("photo_settings").select(SETTINGS_2).maybeSingle();
  if (full.error?.code !== NO_COLUMN) return { ...full, behind: false };
  const old = await db.from("photo_settings").select(SETTINGS).maybeSingle();
  return { ...old, behind: true };
}

function address(kind: "qr" | "trial", id: string, until: string | null): Address | null {
  try {
    return { url: photoUrl(kind, id), until };
  } catch {
    return null;
  }
}

/** Everything the options page shows, with the partner's own session (RLS). Throws on a failed read. */
export async function loadSettingsPage(db: Db, now: Date): Promise<SettingsPage> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error) throw wedding.error;
  if (!wedding.data) return { kind: "no_access" };
  const may = async (action: "read" | "write") => {
    const answer = await db.rpc("has_permission", {
      p_wedding_id: wedding.data!.id,
      p_area: "guests",
      p_action: action,
    });
    if (answer.error) throw answer.error;
    return answer.data === true;
  };
  if (!(await may("read"))) return { kind: "no_access" };

  const [overview, settings, services, canWrite, month] = await Promise.all([
    db.rpc("photo_overview"),
    readSettings(db),
    db
      .from("photo_services")
      .select("kind, state, version, upload_way, failed_code, check_code, space_limit, updated_at"),
    may("write"),
    db.rpc("photo_traffic_month"),
  ]);
  for (const read of [overview, settings, services]) {
    if (read.error) {
      if (MISSING.has(read.error.code ?? "")) return { kind: "unavailable" };
      throw read.error;
    }
  }
  if (month.error && !MISSING.has(month.error.code ?? "")) throw month.error;
  const traffic = month.error ? null : (month.data as { total: number; limit: number });
  const data = overview.data as Overview;
  const row = settings.data;
  const later = settings.behind
    ? null
    : (settings.data as {
        gallery: boolean;
        drive_videos: boolean;
        review_first: boolean;
        guests_until: string | null;
      } | null);
  const rows = (services.data ?? []) as {
    kind: string;
    state: "on" | "paused" | "off";
    version: number;
    upload_way: "direct" | "relay";
    failed_code: string | null;
    check_code: string | null;
    space_limit: number | null;
    updated_at: string;
  }[];

  const service = (kind: CheckKind): ServiceView => {
    const mine = rows.filter((r) => r.kind === kind);
    const live = mine.find((r) => r.state !== "off");
    const counted = data.services.filter((s) => s.kind === kind);
    const now_ = counted.find((s) => s.state !== "off");
    const limit = live ? (live.space_limit ?? PLAN[kind]) : null;
    const total = limit === null ? null : Math.max(0, limit - RESERVE[kind]);
    const room = now_?.room ?? null;
    return {
      kind,
      state: live?.state ?? "off",
      version: live?.version ?? 0,
      way: live?.upload_way ?? "direct",
      failedCode: live?.failed_code ?? null,
      checkCode: live
        ? live.check_code
        : (mine
            .filter((r) => r.check_code)
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]?.check_code ?? null),
      files: now_?.files ?? 0,
      total,
      used: total === null || room === null ? null : Math.max(0, total - room),
      left: counted.filter((s) => s.state === "off").reduce((sum, s) => sum + s.files, 0),
    };
  };

  const trialOn = row?.trial_id && row.trial_until && new Date(row.trial_until) > now;
  return {
    kind: "ok",
    canWrite,
    version: row?.version ?? null,
    enabled: row?.enabled ?? false,
    stopped: row?.stopped ?? false,
    allowVideos: row?.allow_videos ?? true,
    maxPhotoMb: row?.max_photo_mb ?? 15,
    maxVideoMb: row?.max_video_mb ?? 100,
    maxGuestMb: row?.max_guest_mb ?? 200,
    maxTotalMb: row?.max_total_mb ?? null,
    opensOn: data.window?.opens_on ?? null,
    closesOn: data.window?.closes_on ?? null,
    usable: data.usable,
    qrId: row?.qr_id ?? null,
    qr: row?.qr_id ? address("qr", row.qr_id, null) : null,
    trial: trialOn ? address("trial", row.trial_id!, row.trial_until) : null,
    trialFiles: data.totals.trial_files,
    files: data.totals.files,
    deleting: data.totals.deleting,
    services: [service("drive"), service("r2"), service("b2")],
    viewing: settings.behind
      ? null
      : {
          gallery: later?.gallery ?? false,
          reviewFirst: later?.review_first ?? false,
          driveVideos: later?.drive_videos ?? false,
          guestsUntil: later?.guests_until ?? null,
        },
    traffic: traffic ? { total: traffic.total, limit: traffic.limit } : null,
  };
}
