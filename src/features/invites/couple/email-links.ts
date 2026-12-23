import { createLinksAction } from "@/features/rsvp/actions";
import { linkOf, linkTargetOf, type RsvpLink } from "@/features/rsvp/view";
import { emailBoardAction, type EmailBoard } from "./email-actions";
import type { EmailJob } from "./email-plan";
import { DROPPED, type Trouble } from "./email-words";

/** A link the board has just read: not revoked. Whether it works is asked again at every send. */
const readNow = (link: EmailBoard["links"][number]): RsvpLink => ({
  ...link,
  working: true,
  revokedAt: null,
  sharedAt: null,
  createdAt: "",
});

/**
 * The links of the page brought to now: created or revoked since, here or by the partner. `before` = the links the page
 * had when the board was asked for. Only one of those, missing from the board, was revoked: any other is newer than the
 * board, as the one the app creates for a preview (REV4-1).
 */
export function linksOfNow(
  page: readonly RsvpLink[],
  board: EmailBoard["links"],
  before: ReadonlySet<string>,
): RsvpLink[] {
  const now = new Set(board.map((l) => l.id));
  const known = new Set(page.map((l) => l.id));
  return [
    ...page.map((l) => (l.revokedAt === null && !now.has(l.id) && before.has(l.id) ? { ...l, working: false, revokedAt: "now" } : l)),
    ...board.filter((l) => !known.has(l.id)).map(readNow),
  ];
}

export type Linked = Readonly<{ ok: true; jobs: EmailJob[] }> | Readonly<{ ok: false; trouble: Trouble }>;

/**
 * The jobs with their link, created where it was never there (BR10), all together and before anything leaves. Who had
 * one that was revoked never gets here (`linkFor`). One the partner created meanwhile is simply used.
 */
export async function withLinks(jobs: readonly EmailJob[]): Promise<Linked> {
  const missing = new Map(jobs.filter((j) => j.linkId === null).map((j) => [`${j.recipient.kind}:${j.recipient.id}`, j.recipient]));
  if (missing.size === 0) return { ok: true, jobs: [...jobs] };
  try {
    const created = await createLinksAction({ targets: [...missing.values()].map(linkTargetOf) });
    if (!created.ok) return { ok: false, trouble: { text: created.message } };
    const board = await emailBoardAction();
    if (!board.ok) return { ok: false, trouble: { text: board.message } };
    const links = board.data.links.map(readNow);
    return {
      ok: true,
      jobs: jobs.map((job) => (job.linkId === null ? { ...job, linkId: linkOf(job.recipient, links)?.id ?? null } : job)),
    };
  } catch {
    return { ok: false, trouble: DROPPED };
  }
}
