import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { saveTheme, readSavedThemeName, type Db } from "@/features/appearance/data";
import { runDailyJob } from "@/features/jobs/run-daily-job";
import { createSupabaseJobDb } from "@/features/jobs/supabase-job-db";
import type { EmailMessage, EmailSender, EmailSendResult } from "@/lib/email";
import { addDays } from "@/lib/dates/plain-date";
import { isoWeekday } from "@/domain/reminders";
import { retiredThemeName, resolveThemeId } from "@/themes/approved";
import { createWedding, serviceClient, type TestWedding } from "../support/supabase";

/**
 * FEAT-2026-029 AC1: a removed theme saved on the wedding ("toscana") is shown as Velluto and never
 * rewritten: not by the daily job and its email, not by reading it. A page of the previous version
 * still open may save the old name. Real local database, fake sender, fake data only.
 */
const service = serviceClient();

class CaptureSender implements EmailSender {
  readonly transport = "smtp" as const;
  sent: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<EmailSendResult> {
    this.sent.push(message);
    return { ok: true };
  }
}

/** A Thursday to Saturday of a random far year: reminders only, and no clash with other runs. */
function freshDay() {
  for (;;) {
    const today = addDays("2095-01-01", Math.floor(Math.random() * 1_800));
    if ([4, 5, 6].includes(isoWeekday(today)))
      return { today, now: new Date(`${today}T10:00:00Z`) };
  }
}

let w: TestWedding;
const saved = async () =>
  (await service.from("weddings").select("theme_id").eq("id", w.weddingId).single()).data!.theme_id;

beforeAll(async () => {
  vi.stubEnv("EMAIL_LINK_SECRET", "integration-test-link-secret-0123456789");
  w = await createWedding();
});
afterAll(() => {
  vi.unstubAllEnvs();
});

describe("a removed theme still saved (AC1)", () => {
  it("the previous version can still save it, and reading it never rewrites it", async () => {
    expect(await saveTheme(w.founderClient, "toscana")).toEqual({ ok: true });
    expect(await readSavedThemeName(w.founderClient as unknown as Db)).toBe("toscana");
    expect(resolveThemeId(await saved(), null)).toBe("velluto");
    expect(retiredThemeName(await saved())).toBe("Toscana");
    expect(await saved()).toBe("toscana");
  });

  it("the daily job mails with the logo of the translated theme and leaves the name as it is", async () => {
    const { today, now } = freshDay();
    const task = await service.from("tasks").insert({
      wedding_id: w.weddingId,
      title: "Compito finto",
      due_date: today,
      assignee: "both",
    });
    expect(task.error).toBeNull();
    const base = createSupabaseJobDb(service);
    const sender = new CaptureSender();
    const summary = await runDailyJob({
      clock: { now: () => now },
      sender,
      db: {
        ...base,
        recipients: async () =>
          (await base.recipients()).filter((r) => r.weddingId === w.weddingId),
      },
      caps: { daily: 100_000, monthly: 100_000 },
      emailEnabled: true,
      siteUrl: "https://app.example.test",
    });
    expect(summary.ok).toBe(true);
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]!.html).toContain("/brand/email/logo-velluto.png");
    expect(await saved()).toBe("toscana");
  });
});
