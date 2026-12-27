"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { allowedEndpoint } from "@/lib/push/endpoint";
import { getNow } from "@/lib/clock";
import { createClient } from "@/lib/supabase/server";
import { sendTestAlert, type TestResult } from "../run";

/**
 * Server actions of the alerts (FEAT-2026-039). The person always comes from the session; the database decides what
 * is theirs. Addresses and keys are never returned, never logged.
 */
const PAGE = "/altro/avvisi";

const base64Url = (bytes: number) =>
  z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .max(200)
    .transform((value) => Buffer.from(value, "base64url"))
    .refine((value) => value.length === bytes)
    .transform((value) => `\\x${value.toString("hex")}`);

const deviceSchema = z.object({
  endpoint: z.string().refine(allowedEndpoint),
  p256dh: base64Url(65),
  auth: base64Url(16),
  kind: z.enum(["iPhone", "iPad", "Android", "Mac", "Windows", "Computer"]),
});

const id = z.uuid();

export type SaveResult = { ok: true; id: string; showNames: boolean } | { ok: false };

export async function saveDeviceAction(input: unknown): Promise<SaveResult> {
  const parsed = deviceSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  const db = await createClient();
  const { data, error } = await db.rpc("push_device_save", {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.p256dh,
    p_auth: parsed.data.auth,
    p_kind: parsed.data.kind,
  });
  const saved = z.object({ id, show_names: z.boolean() }).safeParse(data);
  if (error || !saved.success) {
    console.error("[push] save:failed");
    return { ok: false };
  }
  revalidatePath(PAGE);
  return { ok: true, id: saved.data.id, showNames: saved.data.show_names };
}

/** `true` also when it was already gone. */
export async function removeDeviceAction(device: unknown): Promise<boolean> {
  const parsed = id.safeParse(device);
  if (!parsed.success) return false;
  const db = await createClient();
  const { error } = await db.rpc("push_device_remove", { p_device: parsed.data });
  if (error) return false;
  revalidatePath(PAGE);
  return true;
}

export async function setNamesAction(device: unknown, show: unknown): Promise<boolean> {
  const parsed = id.safeParse(device);
  if (!parsed.success || typeof show !== "boolean") return false;
  const db = await createClient();
  const { data, error } = await db.rpc("push_device_names", {
    p_device: parsed.data,
    p_show: show,
  });
  if (error || data !== true) return false;
  revalidatePath(PAGE);
  return true;
}

export async function testAlertAction(device: unknown): Promise<TestResult> {
  const parsed = id.safeParse(device);
  if (!parsed.success) return "gone";
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  const user = data?.claims?.sub;
  if (!user) return "gone";
  const result = await sendTestAlert(parsed.data, user, await getNow());
  if (result === "gone" || result === "refused") revalidatePath(PAGE);
  return result;
}

/** The app is open: what was new is seen. Returns the id of the device with this address, if it is saved. */
export async function seenAction(endpoint: unknown): Promise<{ id: string | null } | null> {
  const db = await createClient();
  const { data, error } = await db.rpc("push_seen", {
    ...(allowedEndpoint(endpoint) ? { p_endpoint: endpoint } : {}),
  });
  if (error) return null;
  return { id: typeof data === "string" ? data : null };
}
