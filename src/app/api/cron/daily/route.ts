import { NextResponse } from "next/server";
import { readEmailCaps, readJobSecrets } from "@/lib/app-config";
import { getNow } from "@/lib/clock";
import { EMAIL_JOB_TIMEOUT_MS, loadEmailService, loadEmailServiceWith } from "@/lib/email";
import { flushAlerts } from "@/features/alerts/run";
import { createAdminJobDb, runDailyJob } from "@/features/jobs";
import { isAuthorizedCron } from "@/features/jobs/cron-auth";

/**
 * Daily job (plan §7, AC44): Vercel Cron calls it with `Authorization: Bearer $CRON_SECRET`.
 * It syncs the timeline (a real database query = keep-alive), records the heartbeat and, only when
 * emails are on, sends reminders and the Monday digest.
 *
 * - 401 without the right secret (constant-time check, fails closed when none is configured).
 * - 500 when anything failed, so the scheduler reports it; the body carries counters only: no
 *   address, no name, no error text.
 * - Never cached, never logs the request.
 */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export async function GET(request: Request): Promise<Response> {
  const { cronSecret } = readJobSecrets();
  if (!cronSecret) console.error("[cron] CRON_SECRET is not configured: refusing every call");
  if (!isAuthorizedCron(request.headers.get("authorization"), cronSecret)) {
    return new NextResponse(null, { status: 401, headers: NO_STORE });
  }

  let alerts: Promise<void> | undefined;
  try {
    const now = await getNow();
    // The phone alerts that could not leave (FEAT-2026-039): beside the emails, so neither waits for the other
    // nor fails with it, and well inside the time limit. It never throws.
    alerts = flushAlerts(null, now);
    // Nobody waits for this answer: a long limit and one more try before calling the state `unknown`
    // (the first read of the run hits a cold database).
    const service = await loadEmailService({ limitMs: EMAIL_JOB_TIMEOUT_MS, retries: 1 });
    const summary = await runDailyJob({
      clock: { now: () => now },
      sender: service.sender,
      emailEnabled: service.state === "on",
      emailUnknown: service.state === "unknown",
      // A fresh read before each wedding: a service that turns unknown midway stops the run cleanly.
      checkService: async () =>
        (await loadEmailServiceWith({ limitMs: EMAIL_JOB_TIMEOUT_MS, retries: 1 })).state,
      db: createAdminJobDb(),
      // Reminders and digests only: the guest invitations have their own daily cap.
      caps: { daily: service.jobDailyCap, monthly: readEmailCaps().monthly },
    });
    return NextResponse.json(summary, { status: summary.ok ? 200 : 500, headers: NO_STORE });
  } catch {
    // `runDailyJob` has already logged the failure class and recorded the heartbeat.
    return NextResponse.json({ ok: false }, { status: 500, headers: NO_STORE });
  } finally {
    // the answer waits for them: the function is not frozen with a send half done
    await alerts;
  }
}
