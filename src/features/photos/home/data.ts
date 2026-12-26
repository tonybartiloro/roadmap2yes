/**
 * What the Home says about the guests' photos (BR12, BR17): the card around the day, the notices about
 * the spaces and the reminder of the first year. Runs with the partner's own session (RLS); the caller has
 * already checked `guests/read`. It never fails the Home: anything wrong reads as "nothing to say".
 */
import { countText, isFullCode } from "@/features/photos/couple/model";
import { previewUrl } from "@/features/photos/tickets";
import { photoUrl } from "@/features/photos/tokens";
import { MB } from "@/domain/photos";
import { getNow } from "@/lib/clock";
import { addDays, addMonths, type PlainDate } from "@/lib/dates/plain-date";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export type HomeNotice = {
  id: string;
  tone: "default" | "fault";
  title: string;
  detail: string;
  href: string;
  /** What the couple has to decide (release 2); without it the icon follows the tone. */
  about?: "requests" | "waiting";
};

export type HomePhotos = {
  /** From the day before to the day uploads close; `null` outside. */
  card: {
    count: string;
    thumbs: string[];
    qr: { id: string; url: string } | null;
  } | null;
  notices: HomeNotice[];
};

type Overview = {
  window: { opens_on: string | null; closes_on: string | null } | null;
  services: { id: string; state: "on" | "paused" | "off"; bytes: number; room: number | null }[];
};

const SPACE_NAME: Record<string, string> = {
  drive: "Google Drive",
  b2: "Backblaze",
  r2: "Cloudflare",
};
const SETTINGS_PAGE = "/altro/foto-ospiti";
const PHOTOS_PAGE = "/invitati/foto";
const DECIDE_PAGE = `${PHOTOS_PAGE}?tipo=da-decidere`;
const SENT = ["ready", "hidden", "reported"];
const THUMBS = 4;

function spaceNotice(service: { id: string; kind: string; failed_code: string }): HomeNotice {
  const name = SPACE_NAME[service.kind] ?? "uno spazio";
  const [title, detail] = isFullCode(service.failed_code)
    ? [`Foto: lo spazio di ${name} è pieno`, "Liberate spazio o collegatene un altro."]
    : service.failed_code.endsWith("-RICOLLEGA")
      ? [`Foto: ricollegate ${name}`, "Il consenso che avevate dato non vale più."]
      : [`Foto: ${name} non risponde`, "Controllate il collegamento."];
  return { id: service.id, tone: "fault", title, detail, href: SETTINGS_PAGE };
}

/**
 * Requests to remove and files waiting for a yes (AC11, P1), trials apart. A database without release 2 has
 * no such columns: the counts fail and nothing is said.
 */
async function decideNotices(db: Db, liveIds: string[]): Promise<HomeNotice[]> {
  const count = async (group: "requests" | "waiting", kind: "photo" | "video") => {
    const select = db
      .from("photos")
      .select("id", { count: "exact", head: true })
      .in("service_id", liveIds)
      .eq("trial", false)
      .eq("to_decide", true)
      .eq("kind", kind);
    const answer = await (group === "waiting"
      ? select.eq("state", "hidden")
      : select.in("state", ["ready", "reported"]));
    return answer.error ? 0 : (answer.count ?? 0);
  };
  const [asked, askedVideos, held, heldVideos] = await Promise.all([
    count("requests", "photo"),
    count("requests", "video"),
    count("waiting", "photo"),
    count("waiting", "video"),
  ]);
  // a space that does not break: the number stays with its word
  const what = (photos: number, videos: number) =>
    `${photos + videos}\u00a0${videos === 0 ? "foto" : photos === 0 ? "video" : "file"}`;
  const requests = asked + askedVideos;
  const waiting = held + heldVideos;
  const notices: HomeNotice[] = [];
  if (requests > 0) {
    const it = asked === 0 ? "lo" : "la";
    notices.push({
      id: "requests",
      tone: "default",
      about: "requests",
      title: `Hanno chiesto di togliere ${what(asked, askedVideos)}`,
      detail:
        requests === 1
          ? `Decidete se rimetter${it} o eliminar${it}.`
          : "Decidete se rimetterle o eliminarle.",
      href: DECIDE_PAGE,
    });
  }
  if (waiting > 0) {
    notices.push({
      id: "waiting",
      tone: "default",
      about: "waiting",
      title: `${what(held, heldVideos)} ${waiting === 1 ? "aspetta" : "aspettano"} il vostro sì`,
      detail: "Gli ospiti le vedono solo dopo.",
      href: DECIDE_PAGE,
    });
  }
  return notices;
}

async function read(db: Db, today: PlainDate): Promise<HomePhotos | null> {
  const [overview, settings, services] = await Promise.all([
    db.rpc("photo_overview"),
    db.from("photo_settings").select("enabled, max_total_mb, qr_id").maybeSingle(),
    db.from("photo_services").select("id, kind, state, failed_code"),
  ]);
  if (overview.error || settings.error || services.error) return null;
  const data = overview.data as unknown as Overview;
  const live = services.data.filter((s) => s.state !== "off");
  if (live.length === 0) return null;
  const liveIds = live.map((s) => s.id);
  const enabled = settings.data?.enabled ?? false;

  const count = async (kind: "photo" | "video") => {
    const answer = await db
      .from("photos")
      .select("id", { count: "exact", head: true })
      .in("service_id", liveIds)
      .in("state", SENT)
      .eq("trial", false)
      .eq("kind", kind);
    if (answer.error) throw answer.error;
    return answer.count ?? 0;
  };
  const [photos, videos] = await Promise.all([count("photo"), count("video")]);
  const files = photos + videos;

  // a space that does not answer shows no pictures (BR12)
  const reachable = live
    .filter((s) => !s.failed_code || isFullCode(s.failed_code))
    .map((s) => s.id);
  const opensOn = data.window?.opens_on ?? null;
  const closesOn = data.window?.closes_on ?? null;
  const around = Boolean(opensOn && closesOn && today >= opensOn && today <= closesOn);

  let card: HomePhotos["card"] = null;
  if (around && (enabled || files > 0)) {
    let thumbs: string[] = [];
    if (files > 0 && reachable.length > 0) {
      const latest = await db
        .from("photos")
        .select("id")
        .in("service_id", reachable)
        .eq("state", "ready")
        .eq("trial", false)
        .not("s_ref", "is", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .limit(THUMBS);
      if (latest.error) throw latest.error;
      // the clock the preview route checks the expiry against (outside a request: the real one)
      const now = await getNow().catch(() => new Date());
      thumbs = latest.data.map((p) => previewUrl(p.id, "s", now));
    }
    const qrId = enabled ? (settings.data?.qr_id ?? null) : null;
    card = {
      count: countText(photos, videos),
      thumbs,
      qr: qrId ? { id: qrId, url: photoUrl("qr", qrId) } : null,
    };
  }

  const faults: HomeNotice[] = enabled
    ? live.flatMap((s) =>
        s.state === "on" && s.failed_code
          ? [spaceNotice({ id: s.id, kind: s.kind, failed_code: s.failed_code })]
          : [],
      )
    : [];
  const notices = [...faults, ...(files > 0 ? await decideNotices(db, liveIds) : [])];

  if (enabled && faults.length === 0) {
    const stats = data.services.filter((s) => s.state !== "off");
    const rooms = stats.filter((s) => s.state === "on").map((s) => s.room);
    const used = stats.reduce((sum, s) => sum + s.bytes, 0);
    const limit = settings.data?.max_total_mb;
    const noRoom = rooms.length > 0 && rooms.every((room) => room !== null && room <= 0);
    if (noRoom || (limit && used >= limit * MB)) {
      notices.push({
        id: "full",
        tone: "fault",
        title: "Lo spazio per le foto è finito",
        detail: "Gli ospiti non possono più caricare.",
        href: SETTINGS_PAGE,
      });
    }
  }

  // BR17: the wedding is the day after uploads open. The notices of the Home cannot be dismissed, so this one
  // stays the thirty days before the first anniversary and then goes.
  const year = opensOn ? addMonths(addDays(opensOn, 1), 12) : null;
  if (year && files > 0 && today >= addDays(year, -30) && today < year) {
    notices.push({
      id: "year",
      tone: "default",
      title: "Salvate le foto sul vostro computer",
      detail: "Sta per passare un anno: con “Scarica tutto” ne tenete una copia.",
      // the page loads itself again when reached like this: its policy is its own
      href: `${PHOTOS_PAGE}/scarica`,
    });
  }

  return card || notices.length > 0 ? { card, notices } : null;
}

export async function loadHomePhotos(db: Db, today: PlainDate): Promise<HomePhotos | null> {
  try {
    return await read(db, today);
  } catch {
    return null;
  }
}
