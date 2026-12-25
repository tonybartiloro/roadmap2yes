import { NextResponse } from "next/server";
import { readJobSecrets } from "@/lib/app-config";
import { getNow } from "@/lib/clock";
import { isAuthorizedCron } from "@/features/jobs/cron-auth";
import { runPhotoJob } from "@/features/photos/jobs/daily";

/**
 * Daily job of the guest photos, called by Vercel Cron like `/api/cron/daily` and apart from it, so
 * that neither can stop the other. 401 without the secret; 500 when the database did not answer.
 * The body carries counters only and the log a code only.
 */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export async function GET(request: Request): Promise<Response> {
  const { cronSecret } = readJobSecrets();
  if (!cronSecret) console.error("[cron] CRON_SECRET is not configured: refusing every call");
  if (!isAuthorizedCron(request.headers.get("authorization"), cronSecret)) {
    return new NextResponse(null, { status: 401, headers: NO_STORE });
  }
  const summary = await runPhotoJob(await getNow());
  if (!summary.ok) console.error("foto: job failed");
  return NextResponse.json(summary, { status: summary.ok ? 200 : 500, headers: NO_STORE });
}
