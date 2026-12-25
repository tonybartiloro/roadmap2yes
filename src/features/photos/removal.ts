import "server-only";
// By the full path: a source test reads "./service-store" as the email one.
import { noteStorageFailure, openPhotoStorage } from "@/features/photos/service-store";
import type { Storage } from "@/lib/storage";
import {
  photoDeleted,
  photoSweep,
  type PhotoObject,
  type ServiceRef,
  type TrashObject,
} from "./public-rpc";

/**
 * Taking files off the services (BR5, AC7): the row stays "deleting" until the service confirms; what is left is
 * tried again by the daily job.
 */
type Opened = Awaited<ReturnType<typeof openPhotoStorage>>;
type Cache = Map<string, Promise<Opened>>;

function storageOf(service: ServiceRef, cache: Cache): Promise<Opened> {
  let opened = cache.get(service.id);
  if (!opened) {
    opened = openPhotoStorage(service.id).catch(() => null);
    cache.set(service.id, opened);
  }
  return opened;
}

async function removeOne(
  storage: Storage,
  object: {
    ref: string;
    version: string | null;
    uploadRef: string | null;
    bytes: number;
    way: "direct" | "relay";
  },
): Promise<void> {
  const { ref, uploadRef, bytes, way } = object;
  if (uploadRef) await storage.abort({ ref, uploadRef, bytes, way });
  // Abort does not delete an object already completed.
  await storage.remove(ref, object.version ?? undefined);
}

async function attempt(service: ServiceRef, cache: Cache, work: (s: Storage) => Promise<void>) {
  const opened = await storageOf(service, cache);
  if (!opened) return false;
  try {
    await work(opened.storage);
    return true;
  } catch (error) {
    await noteStorageFailure(opened.service, 7, error);
    return false;
  }
}

const removePhoto = (object: PhotoObject, cache: Cache) =>
  object.ref === null && object.previews.length === 0
    ? Promise.resolve(true)
    : attempt(object.service, cache, async (storage) => {
        if (object.ref !== null) {
          await removeOne(storage, {
            ref: object.ref,
            version: object.version,
            uploadRef: object.finished ? null : object.uploadRef,
            bytes: object.bytes,
            way: object.way,
          });
        }
        for (const preview of object.previews) {
          await storage.remove(preview.ref, preview.version ?? undefined);
        }
      });

const removeTrash = (entry: TrashObject, cache: Cache) =>
  attempt(entry.service, cache, (storage) =>
    removeOne(storage, { ...entry, bytes: 0, way: "direct" }),
  );

/** One "deleting" file, at once (guest's delete, refused upload). false = left for the job. */
export async function removeNow(object: PhotoObject): Promise<boolean> {
  return (await removePhoto(object, new Map())) && photoDeleted([object.id], []);
}

export type RemovalBatch = {
  /** Files removed and confirmed in this batch. */
  removed: number;
  /** Tried and not removed. */
  failed: number;
  /** Still "deleting" after it (of the wedding, if asked). */
  left: number;
  /** Leftover objects (replaced, moved, abandoned) removed in this batch, and still waiting after it. */
  trashRemoved: number;
  trashLeft: number;
  /** The connected services, for the job's other chores. */
  services: ServiceRef[];
};

/**
 * One batch of what is waiting (`photo_sweep`): the couple's deletion (with `weddingId`, repeat while `removed`
 * and `left` are above zero) and the daily job. null = the database did not answer.
 */
export async function removeBatch(input: {
  limit: number;
  now: Date;
  weddingId?: string;
}): Promise<RemovalBatch | null> {
  const batch = await photoSweep(input);
  if (!batch) return null;
  const cache: Cache = new Map();
  const ids: string[] = [];
  const trashIds: number[] = [];
  let failed = 0;
  for (const object of batch.deleting) {
    if (await removePhoto(object, cache)) ids.push(object.id);
    else failed += 1;
  }
  for (const entry of batch.trash) {
    if (await removeTrash(entry, cache)) trashIds.push(entry.id);
    else failed += 1;
  }
  const saved = ids.length + trashIds.length === 0 || (await photoDeleted(ids, trashIds));
  const removed = saved ? ids.length : 0;
  const trashRemoved = saved ? trashIds.length : 0;
  return {
    removed,
    failed,
    left: Math.max(0, batch.left - removed),
    trashRemoved,
    trashLeft: Math.max(0, batch.trashLeft - trashRemoved),
    services: batch.services,
  };
}
