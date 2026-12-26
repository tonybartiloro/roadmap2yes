import "server-only";
import { someoneComes } from "@/features/rsvp/public/programme";
import type { Person } from "@/features/rsvp/public/state";
import { photoCard } from "../public-rpc";
import { photosCard, type PhotosCard } from "./card";

/** For the server page of `/rsvp/{token}`: null on any doubt, and the page is the one without photos. */
export async function loadPhotosCard(input: {
  token: string;
  people: readonly Person[];
  now: Date;
}): Promise<PhotosCard | null> {
  if (!someoneComes(input.people)) return null;
  const read = await photoCard({ token: input.token, now: input.now });
  return read ? photosCard(input.token, read) : null;
}
