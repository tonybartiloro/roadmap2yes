import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { readSupabasePublicConfig, readSupabaseSecretKey } from "@/lib/app-config";

/**
 * Supabase client with the SECRET key: bypasses RLS. It lives only here, server-only, and the
 * ESLint rule `no-restricted-imports` allows importing this module from 10 scopes only:
 *   1. src/features/auth/{login,bootstrap}.ts
 *   2. src/features/accounts/admin-ops.ts   (authorized FIRST by the DB: `authorize_account_op`)
 *   3. src/features/jobs/**
 *   4. src/app/(public)/email/**
 *   5. src/features/rsvp/public-rpc.ts      (only the rsvp_* RPCs of the guest page, ADR-0003, and the
 *                                            read-only test_page*, ADR-0020)
 *   6. src/features/auth/recovery.ts        (recovery_take, generateLink, reads of the member's
 *                                            wedding; no writes, ADR-0009)
 *   7. src/lib/email/service-store.ts       (only email_service_read / email_service_report, ADR-0010)
 *   8. src/features/photos/public-rpc.ts    (only the photo_* RPCs of the guests' page, ADR-0017)
 *   9. src/features/photos/service-store.ts (only the photo_service_* RPCs: the storage keys, ADR-0017)
 *  10. src/features/alerts/push-store.ts    (only the push_* RPCs of the server: a guest's answer has no
 *                                            session, ADR-0022)
 * Do not add scopes without an ADR-0001 update and a security review.
 */
export function createAdminClient() {
  const { url } = readSupabasePublicConfig();
  return createSupabaseClient(url, readSupabaseSecretKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
