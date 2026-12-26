import "server-only";
import { photoTidy, type ServiceRef } from "@/features/photos/public-rpc";
import { errorCode, unanswered } from "@/lib/storage";
import { removeBatch } from "@/features/photos/removal";
// By the full path: a source test reads "./service-store" as the email one.
import {
  noteStorageFailure,
  openPhotoStorage,
  reportPhotoService,
  savePhotoSpace,
} from "@/features/photos/service-store";

/**
 * The daily job of the guest photos (plan: its own cron, apart from the email one). Old reports and
 * phones of deleted people (`photo_tidy`), housekeeping and
 * the files waiting to be deleted (`photo_sweep`), then every connected service is asked for its
 * space: that keeps the Google permission in use and, when it answers, lets a service that had
 * refused take files again. Running it twice does no harm. Returns counters only.
 */
export type PhotoJobSummary = {
  /** false = the database did not answer or the job broke: what failed on a service is not this. */
  ok: boolean;
  /** Files deleted and confirmed. */
  removed: number;
  /** Deletions tried and not done: tried again tomorrow. */
  failed: number;
  /** Files still waiting to be deleted. */
  left: number;
  /** Connected services that answered, and that did not. */
  answered: number;
  silent: number;
  /** The time was over before the work was. */
  cut: boolean;
};

/** Under the route's `maxDuration` of 60 s: the answer leaves even when a service hangs. */
export const PHOTO_JOB_MS = 45_000;
const BATCH = 20;
/** Between the two questions to a service that did not answer: one lost call marks nothing. */
export const PHOTO_ASK_AGAIN_MS = 5_000;

async function checkService(ref: ServiceRef, summary: PhotoJobSummary): Promise<void> {
  const opened = await openPhotoStorage(ref.id).catch(() => null);
  if (!opened) {
    summary.silent += 1;
    return;
  }
  const { storage, service } = opened;
  try {
    const space = await storage.space().catch(async (error) => {
      if (!unanswered(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, PHOTO_ASK_AGAIN_MS));
      return storage.space();
    });
    await reportPhotoService(service.id, service.version, null);
    await savePhotoSpace(service.id, space);
    summary.answered += 1;
  } catch (error) {
    // Silent twice: new files skip it (a silence for 10 minutes, a refusal until it is put right).
    if (!(await noteStorageFailure(service, 4, error)) && unanswered(error)) {
      await reportPhotoService(service.id, service.version, errorCode(service.kind, 4, error));
    }
    summary.silent += 1;
  }
}

async function work(now: Date, deadline: number, summary: PhotoJobSummary): Promise<void> {
  if ((await photoTidy(now)) === null) summary.ok = false;
  let batch = await removeBatch({ limit: BATCH, now });
  if (!batch) {
    summary.ok = false;
    return;
  }
  summary.removed = batch.removed;
  summary.failed = batch.failed;
  summary.left = batch.left;
  await Promise.all(batch.services.map((ref) => checkService(ref, summary)));
  // More batches while they get somewhere: a service that is down is left for tomorrow.
  while ((batch.left > 0 && batch.removed > 0) || (batch.trashLeft > 0 && batch.trashRemoved > 0)) {
    if (Date.now() >= deadline) {
      summary.cut = true;
      return;
    }
    batch = await removeBatch({ limit: BATCH, now });
    if (!batch) {
      summary.ok = false;
      return;
    }
    summary.removed += batch.removed;
    summary.failed += batch.failed;
    summary.left = batch.left;
  }
}

export async function runPhotoJob(now: Date, budgetMs = PHOTO_JOB_MS): Promise<PhotoJobSummary> {
  const summary: PhotoJobSummary = {
    ok: true,
    removed: 0,
    failed: 0,
    left: 0,
    answered: 0,
    silent: 0,
    cut: false,
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const over = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      summary.cut = true;
      resolve();
    }, budgetMs);
  });
  const running = work(now, Date.now() + budgetMs, summary).catch(() => {
    summary.ok = false;
  });
  await Promise.race([running, over]);
  clearTimeout(timer);
  return { ...summary };
}
