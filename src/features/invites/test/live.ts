import "server-only";
import type { PageLinks } from "@/domain/page/contract";
import { photosCard, type PhotosCard } from "@/features/photos/link/card";
import { rsvpLoadTestPage, type RsvpPageData, type TestPageRead } from "@/features/rsvp/public-rpc";
import { testPageData } from "./page-data";
import { readPageTicket, type PageData } from "./ticket";

/**
 * What a guest of the test's event would see NOW (FEAT-2026-039): day, place, deadline, gift list, what the couple
 * wrote, programme and photos are read from the database by the wedding id of the ticket, read-only; names, design
 * and words stay the ones of the ticket. The wedding id stays here.
 */

/** Where the photos button of a test goes: nowhere, `NoSend` says why. */
export const NO_PHOTOS_PAGE = "#prova-foto";

export type TestLive = Pick<TestPageRead, "info" | "programme"> & {
  page: RsvpPageData;
  photos: PhotosCard | null;
  links: PageLinks;
};

/** null = a ticket made before, or the database cannot say: the page is the one from the ticket alone. */
export async function testLive(
  ticket: string,
  data: PageData,
  now: Date,
): Promise<TestLive | null> {
  if (!data.weddingId) return null;
  const read = await rsvpLoadTestPage({
    weddingId: data.weddingId,
    party: data.event === "party",
    now,
  });
  if (!read) return null;
  const { date, location, deadline, gifts, info, programme } = read;
  const card = read.photos ? photosCard("", read.photos) : null;
  if (card?.button) card.button.href = NO_PHOTOS_PAGE;
  const address = `/rsvp/prova/${ticket}`;
  return {
    page: { ...testPageData(data, now), date, location, deadline, gifts },
    info,
    programme,
    photos: card,
    links: {
      image: (slot, size, stamp) => `${address}/immagine/${slot}-${size}-${stamp}.jpg`,
      calendar: (event) => `${address}/calendario?per=${event}`,
    },
  };
}

/** For the routes under a ticket: what it says, only while it is good and carries a wedding. */
export function ticketWedding(
  ticket: string,
  now: Date,
): (PageData & { weddingId: string }) | null {
  const read = readPageTicket(ticket, now);
  return read.ok && read.data.weddingId ? { ...read.data, weddingId: read.data.weddingId } : null;
}
