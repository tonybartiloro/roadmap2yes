/**
 * "Guardala come un ospite" (FEAT-2026-039): the guest page of a sample family with the couple's saved
 * content. It only READS, with the USER'S client; the same parts the database gives a link, filtered the
 * same way (`rsvp_page`, `rsvp_info`, `private.rsvp_programme_json`). No token, nothing written.
 */
import { pickInfo, type WeddingPageInfo } from "@/domain/page/contract";
import { SAMPLE_FAMILY, type PaletteNumber } from "@/domain/invites";
import { momentsFor, orderMoments } from "@/domain/programme";
import { guestView } from "@/features/gifts/guest-preview";
import { loadGifts } from "@/features/gifts/data";
import { loadReservations } from "@/features/gifts/reservations";
import { chosenDateAndPlace, loadInvites, readDateAndPlace } from "@/features/invites/data";
import { loadPage } from "@/features/page/couple/data";
import type { Db, PageData } from "@/features/page/couple/types";
import { PART_TITLES } from "@/features/page/couple/view";
import type { PhotosCard } from "@/features/photos/link/card";
import { photosCard } from "@/features/photos/link/card";
import { loadProgramme } from "@/features/programme/data";
import type { RsvpPageData, RsvpPerson } from "@/features/rsvp/public-rpc";
import type { PublicGifts } from "@/features/rsvp/public/gifts";
import type { PublicProgramme } from "@/features/rsvp/public/programme";
import { answersEnd, quotedDeadline } from "@/features/rsvp/view";
import { todayInRome } from "@/lib/dates/plain-date";

export type PreviewOptions = {
  /** `party` = a family invited to the party only. */
  view: "tutto" | "party";
  /** The family has said yes: the programme and the photos show only then. */
  answered: boolean;
  /** Also the parts switched off that have something in them. */
  showOff: boolean;
};

export type Preview = {
  page: RsvpPageData;
  info: WeddingPageInfo;
  programme: PublicProgramme | null;
  photos: PhotosCard | null;
  /** Names of the parts the guests do not see. */
  off: string[];
  /** Some of them have content: "Mostra anche le parti spente" changes something. */
  offWithContent: boolean;
  /** The place is hidden until the couple confirms it. */
  placeToConfirm: boolean;
};

export type PreviewLoad = { status: "off" } | { status: "error" } | ({ status: "ready" } & Preview);

/** Where the preview has no address of its own (calendar, photos): it stays on the page. */
export const NOWHERE = "#contenuto";

/** As `rsvp_info` gives it: only what is shown, then cleaned by the same `pickInfo` of the guests. */
function infoOf(data: PageData, showOff: boolean): WeddingPageInfo {
  const { parts, photos } = data;
  const shown = (part: keyof typeof parts) => showOff || parts[part].visible;
  const image = (slot: "cover" | "story") => {
    const photo = photos[slot];
    return photo ? { stamp: photo.stamp, w: photo.width, h: photo.height } : null;
  };
  const { place, story, dress } = parts;
  return pickInfo({
    cover: shown("cover") ? image("cover") : null,
    place:
      shown("place") && place.confirmed && place.body
        ? {
            address: place.body,
            note: place.note,
            lat: place.lat,
            lon: place.lon,
            map: place.map,
          }
        : null,
    story: shown("story") && story.body ? { text: story.body, photo: image("story") } : null,
    dress:
      shown("dress") && (dress.body || dress.colours.length > 0)
        ? { text: dress.body ?? "", colours: dress.colours }
        : null,
  });
}

/** A part of this page is off when the guests do not get it; `full` = it has something. */
function partState(data: PageData) {
  const { parts, photos } = data;
  const full = {
    cover: photos.cover !== null,
    place: parts.place.body !== null,
    story: parts.story.body !== null,
    dress: parts.dress.body !== null || parts.dress.colours.length > 0,
  };
  return (["cover", "place", "story", "dress"] as const).map((part) => ({
    title: PART_TITLES[part],
    off: !parts[part].visible || !full[part],
    full: full[part],
  }));
}

type Section<T> = { title: string; off: boolean; full: boolean; value: T | null };

async function programmeOf(db: Db, options: PreviewOptions): Promise<Section<PublicProgramme>> {
  const read = await loadProgramme(db);
  const title = "Programma della giornata";
  if (read.status !== "ready") return { title, off: false, full: false, value: null };
  const moments = orderMoments(
    momentsFor(read.moments, options.view === "party" ? "party" : "everything"),
  ).map((m) => ({ starts: m.starts, title: m.title, place: m.place, note: m.note, for: null }));
  const full = moments.length > 0;
  return {
    title,
    off: !read.visible || !full,
    full,
    value: full && (read.visible || options.showOff) ? { moments } : null,
  };
}

/** Null title = this person may not read the list: said nowhere. */
async function giftsOf(db: Db, showOff: boolean): Promise<Section<PublicGifts> | null> {
  try {
    const [list, reservations, settings, wedding] = await Promise.all([
      loadGifts(db),
      loadReservations(db).catch(() => ({ rows: [] })),
      db.from("gift_settings").select("visible").maybeSingle(),
      db.from("weddings").select("id").limit(1).maybeSingle(),
    ]);
    const allowed = await db.rpc("has_permission", {
      p_wedding_id: wedding.data!.id,
      p_area: "gifts",
      p_action: "read",
    });
    if (settings.error || allowed.data !== true) return null;
    const gifts = guestView(list.items, list.received, reservations.rows);
    const visible = settings.data?.visible !== false;
    const full = (gifts?.items.length ?? 0) > 0;
    return {
      title: "Lista nozze",
      off: !visible || !full,
      full,
      value: full && (visible || showOff) ? gifts : null,
    };
  } catch {
    return null;
  }
}

async function photosOf(db: Db, showOff: boolean, now: Date): Promise<Section<PhotosCard> | null> {
  const [settings, overview] = await Promise.all([
    db.from("photo_settings").select("enabled, stopped, gallery").maybeSingle(),
    db.rpc("photo_overview"),
  ]);
  if (settings.error) return null;
  const title = "Foto e video degli ospiti";
  if (!settings.data) return { title, off: true, full: false, value: null };
  const { enabled, stopped, gallery } = settings.data;
  const window = (overview.data as { window?: { opens_on: string; closes_on: string } } | null)
    ?.window;
  const today = todayInRome(now);
  const state =
    !window?.opens_on || today < window.opens_on
      ? "not_open"
      : today > window.closes_on
        ? "closed"
        : stopped
          ? "stopped"
          : "open";
  const card = photosCard("anteprima", { state, opensOn: window?.opens_on ?? null, gallery });
  if (card?.button) card.button.href = NOWHERE;
  return { title, off: !enabled, full: true, value: enabled || showOff ? card : null };
}

/** The sample family, with invented names. */
function family(options: PreviewOptions, now: Date): RsvpPerson[] {
  const party = options.view === "party";
  return SAMPLE_FAMILY.slice(0, party ? 2 : 3).map((person, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    first_name: person.firstName,
    last_name: null,
    category: person.category,
    status: options.answered ? "yes" : null,
    diet: [],
    diet_note: null,
    answered_at: options.answered ? now.toISOString() : null,
    ...(party ? { party_only: true } : {}),
  }));
}

export async function loadPreview(
  db: Db,
  options: PreviewOptions,
  now: Date,
): Promise<PreviewLoad> {
  try {
    const [couplePage, partners, decisions, invites, deadline] = await Promise.all([
      loadPage(db),
      db.from("wedding_partners").select("slot, first_name"),
      chosenDateAndPlace(db),
      loadInvites(db).catch(() => null),
      db.from("rsvp_settings").select("responses_until").maybeSingle(),
    ]);
    if (couplePage.status !== "ready") return { status: couplePage.status };
    if (partners.error || decisions.error) return { status: "error" };

    const [{ date, location }, programme, gifts, photos] = await Promise.all([
      readDateAndPlace(db, decisions.data ?? []),
      programmeOf(db, options),
      giftsOf(db, options.showOff),
      photosOf(db, options.showOff, now),
    ]);

    const settings = invites?.settings;
    const nameOf = (slot: string) =>
      partners.data.find((p) => p.slot === slot)?.first_name?.trim() || null;
    const couple: RsvpPageData["couple"] = [nameOf("A"), nameOf("B")];
    if (settings?.firstPartner === 2) couple.reverse();
    // As `rsvp_page`: from date + 31 answers are closed, with or without a deadline, and there is no list.
    const end = answersEnd(date);
    const today = todayInRome(now);
    const ended = end !== null && today > end;
    const until = quotedDeadline(deadline.data?.responses_until, date) ?? (ended ? end : null);
    const event = options.view === "party" ? "party" : "wedding";
    const time = (event === "party" ? settings?.partyTime : settings?.ceremonyTime) ?? null;
    // Only the hour of this kind of guest. `people` is empty on purpose: no card to open over the page.
    const part = { style: "", palette: 1 as PaletteNumber, phrase: null, time };

    const sections = [...partState(couplePage), programme, gifts, photos].filter(
      (section) => section !== null,
    );
    return {
      status: "ready",
      page: {
        couple,
        date,
        location: location ? { name: location.title, comune: location.comune } : null,
        deadline: until ? { on: until, closed: today > until } : null,
        people: family(options, now),
        gifts: ended ? null : (gifts?.value ?? null),
        invitation: {
          first: 1,
          people: [],
          wedding: event === "wedding" ? part : null,
          party: event === "party" ? part : null,
        },
      },
      info: infoOf(couplePage, options.showOff),
      programme: programme.value,
      photos: photos?.value ?? null,
      off: sections.filter((s) => s.off).map((s) => s.title),
      offWithContent: sections.some((s) => s.off && s.full),
      placeToConfirm: couplePage.parts.place.body !== null && !couplePage.parts.place.confirmed,
    };
  } catch {
    return { status: "error" };
  }
}
