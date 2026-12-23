"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { clientIp } from "@/features/auth/limiter-keys";
import { verifyCurrentCode } from "@/features/auth/login";
import { readSiteUrl } from "@/lib/app-config";
import { loadEmailService, loadEmailServiceWith } from "@/lib/email/service";
import { openSecret, sealSecret } from "@/lib/email/secret-box";
import { readStoredService, saveStoredService, takeTestSlot } from "@/lib/email/service-store";
import { createClient } from "@/lib/supabase/server";
import { getActiveThemeId } from "@/themes/server";
import { COPY } from "./copy";
import type { Db } from "./data";
import { loadRecipients, sendServiceNotices } from "./notify";
import { defaultSender, parseServiceForm, runServiceAction, type Change } from "./run";
import type { ServiceActionState, ServiceName } from "./types";

/**
 * The only server action of "Servizio email": test, save, switch on, switch off, remove. The form's password or
 * key stays inside this call (see `run.ts`); the state it returns carries texts only. Who is acting comes from
 * `auth.getUser()` (verified by Auth), never from the form. After a change, both partners get a notice after the
 * answer, through the service that was on BEFORE the change (else the new one): best effort, never blocking.
 */
export async function serviceAction(
  _previous: ServiceActionState,
  formData: FormData,
): Promise<ServiceActionState> {
  const input = parseServiceForm(formData);
  if (!input) return { status: "error", kind: "other", message: COPY.errors.generic };
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getUser();
  const userId = data?.user?.id;
  const email = data?.user?.email ?? "";
  if (!userId || !email) return { status: "error", kind: "other", message: COPY.errors.session };

  const before = await loadEmailService();
  let change: { what: Change; service: ServiceName } | null = null;
  const result = await runServiceAction(
    {
      db,
      userId,
      userEmail: email,
      ip: clientIp(await headers()),
      readStored: readStoredService,
      save: saveStoredService,
      takeSlot: takeTestSlot,
      verifyCode: verifyCurrentCode,
      makeSender: defaultSender,
      seal: sealSecret,
      open: openSecret,
      changed: (what, service) => {
        change = { what, service };
      },
    },
    input,
  );
  if (result.status !== "ok") return result;

  revalidatePath("/", "layout");
  const done = change as { what: Change; service: ServiceName } | null;
  if (done) {
    const { recipients, actorName } = await loadRecipients(db, userId);
    const context = {
      recipients,
      actorName,
      pageUrl: `${readSiteUrl()}/altro/servizio-email`,
      themeId: await getActiveThemeId(),
    };
    after(async () => {
      try {
        const sender =
          before.state === "on" ? before.sender : (await loadEmailServiceWith()).sender;
        await sendServiceNotices(sender, context, done.what, done.service);
      } catch {
        // Best effort.
      }
    });
  }
  return result;
}
