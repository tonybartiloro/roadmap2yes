import "server-only";
import { after } from "next/server";
import { readSiteUrl } from "@/lib/app-config";
import { sendPush, type SendOutcome } from "@/lib/push/send";
import { hashRsvpToken } from "@/features/rsvp/token";
import { openKeys } from "./keys";
import { noteAnswer, settle, takePending, takeTest, type Target } from "./push-store";
import { alertPayload, alertText, ANSWERS_PATH, SETTINGS_PATH, TEST_TEXT, TOPICS } from "./texts";

/**
 * From a saved answer to the phones (ADR-0022). Everything here runs after the guest has been answered and never
 * throws: a slow or broken alert service, or a database without the migration, changes nothing for the guest.
 */

/** Who answers together gives one alert. */
export const GATHER_MS = 30_000;

async function deliver(target: Target, title: string, path: string): Promise<SendOutcome> {
  const keys = openKeys(target.weddingId, target);
  if (!keys) return "retry";
  const site = readSiteUrl();
  return sendPush({
    endpoint: target.endpoint,
    p256dh: target.p256dh,
    auth: target.auth,
    keys,
    subject: site,
    topic: path === SETTINGS_PATH ? TOPICS.test : TOPICS.answers,
    payload: alertPayload(title, path, site),
  });
}

/** Sends what is waiting, of one wedding or of all. */
export async function flushAlerts(weddingId: string | null, now: Date): Promise<void> {
  try {
    const pending = await takePending(weddingId, now);
    await Promise.all(
      pending.map(async (one) => {
        try {
          await settle(one, await deliver(one, alertText(one), ANSWERS_PATH));
        } catch {
          console.error("[push] send:failed");
        }
      }),
    );
  } catch {
    console.error("[push] flush:failed");
  }
}

export async function afterAnswer(token: string, now: Date, waitMs = GATHER_MS): Promise<void> {
  try {
    const weddingId = await noteAnswer(hashRsvpToken(token), now);
    if (!weddingId) return;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    await flushAlerts(weddingId, new Date(now.getTime() + waitMs));
  } catch {
    console.error("[push] answer:failed");
  }
}

/** Called once the answer is saved; returns at once. */
export function alertAfterAnswer(token: string, now: Date): void {
  try {
    after(() => afterAnswer(token, now));
  } catch {
    // no request to run after: the morning job says it
  }
}

export type TestResult = "sent" | "limit" | "gone" | "refused" | "unreachable";

export async function sendTestAlert(
  deviceId: string,
  userId: string,
  now: Date,
): Promise<TestResult> {
  const target = await takeTest(deviceId, userId, now);
  if (target === null) return "unreachable";
  if (target === "gone" || target === "limit") return target;
  const outcome = await deliver(target, TEST_TEXT, SETTINGS_PATH);
  // a test that did not leave is not something to say later
  if (outcome === "retry") return "unreachable";
  await settle(target, outcome);
  return outcome;
}
