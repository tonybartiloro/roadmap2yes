import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Seventh scope of the secret key (ADR-0010): reads the stored email service and reports a refused access.
 * Only the two RPCs below, nothing else: a source test (`tests/unit/email-service-scope.test.ts`) pins it.
 * The box comes back as base64 and is opened by `secret-box.ts`; nothing here logs or rethrows a value.
 */
export type StoredEmailService = {
  id: string;
  wedding_id: string;
  service: "gmail" | "resend";
  address: string | null;
  sender_name: string | null;
  reply_to: string | null;
  guest_daily_cap: number | null;
  secret_box: string | null;
  secret_saved_at: string | null;
  tested_at: string | null;
  is_active: boolean;
  failed_code: string | null;
  failed_at: string | null;
  version: number;
};

export class ServiceStoreError extends Error {
  readonly code: string;
  constructor(code = "email_service_store_failed") {
    super(code);
    this.name = "ServiceStoreError";
    this.code = code;
  }
}

/** The active service (no arguments) or the one asked for. `null` = nothing stored. Throws only `ServiceStoreError`. */
export async function readStoredService(
  options: {
    weddingId?: string;
    service?: "gmail" | "resend";
    signal?: AbortSignal;
    /** `false` = the database does not return the box at all (pages, layout): `secret_box` comes back null. */
    withSecret?: boolean;
  } = {},
): Promise<StoredEmailService | null> {
  try {
    let call = createAdminClient().rpc("email_service_read", {
      ...(options.weddingId ? { p_wedding_id: options.weddingId } : {}),
      ...(options.service ? { p_service: options.service } : {}),
      p_with_secret: options.withSecret ?? true,
    });
    if (options.signal) call = call.abortSignal(options.signal);
    const { data, error } = await call;
    if (error) throw new ServiceStoreError();
    return (data ?? null) as unknown as StoredEmailService | null;
  } catch {
    throw new ServiceStoreError();
  }
}

export type StoredServiceSave = {
  service: "gmail" | "resend";
  /** `null` = create. */
  expectedVersion: number | null;
  fields: Record<string, string | number | null>;
  /** A sealed box (`sealSecret`), or `null` to keep the stored secret. */
  secretBox: Uint8Array | null;
  tested: boolean;
};

/**
 * Saves on behalf of a partner whose identity and permission the caller has already checked (the RPC checks the
 * permission of `actorId` again). Returns the RPC answer; throws only `ServiceStoreError` or the RPC's fixed code
 * (`changed_elsewhere`, `test_needed`, ...), never a value.
 */
export async function saveStoredService(actorId: string, save: StoredServiceSave): Promise<unknown> {
  const hex = save.secretBox ? `\\x${Buffer.from(save.secretBox).toString("hex")}` : null;
  let result;
  try {
    result = await createAdminClient().rpc("email_service_save", {
      p_actor: actorId,
      p_service: save.service,
      p_expected_version: save.expectedVersion as number,
      p_fields: save.fields,
      p_secret: hex as string,
      p_tested: save.tested,
    });
  } catch {
    throw new ServiceStoreError();
  }
  if (result.error) {
    const code = /^[a-z_]{3,40}$/.test(result.error.message) ? result.error.message : "email_service_store_failed";
    throw new ServiceStoreError(code);
  }
  return result.data;
}

/** One slot of the test-send limiter of `actorId` (database side, shared by every instance). `false` = no slot. */
export async function takeTestSlot(actorId: string): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient().rpc("email_service_test_take", { p_actor: actorId });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Marks the stored service as refused (only if it is still that version). Never throws. */
export async function reportStoredFailure(id: string, version: number, code: string): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient().rpc("email_service_report", {
      p_id: id,
      p_version: version,
      p_code: code,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}
