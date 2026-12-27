"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { validateAccessCode } from "@/lib/access-code";
import { readSiteUrl } from "@/lib/app-config";
import { displayName } from "@/lib/display-name";
import { loadEmailService, type EmailSender } from "@/lib/email";
import { renderEmailChangedNotice } from "@/lib/email/templates";
import { createClient } from "@/lib/supabase/server";
import { getActiveThemeId } from "@/themes/server";
import { classifyDbError } from "@/lib/supabase/errors";
import { changeOwnCode, changeOwnEmail } from "@/features/accounts/admin-ops";
import { keepOnlyThisDevice } from "@/features/alerts/keep-only";
import { ensureBootstrapUser, isBootstrapEmail } from "./bootstrap";
import type { FormState } from "./form-state";
import { clientIp } from "./limiter-keys";
import { limitedPasswordLogin, verifyCurrentCode, type LoginOutcome } from "./login";
import {
  EMAILS_DIFFER,
  EMAIL_NOT_USABLE,
  GENERIC_FAILURE,
  INVALID_CREDENTIALS,
  RECOVERY_LINK_INVALID,
  RECOVERY_SENT,
  SAME_EMAIL,
  SESSION_EXPIRED,
  UNAVAILABLE,
  WRONG_CURRENT_CODE,
  tooManyAttempts,
} from "./messages";
import { HOME_PATH, resolvePostLogin, type PostLoginUser } from "./post-login";
import { sendRecovery } from "./recovery";
import {
  changeCodeSchema,
  changeEmailSchema,
  formFields,
  recoveryConfirmSchema,
  recoveryRequestSchema,
  signInSchema,
} from "./schemas";

/**
 * Server actions of access and account (plan §4.3, §4.5, §4.6). Session ALWAYS from the cookies
 * (never an id or token argument), then the DB decides. Errors are neutral; codes are never
 * logged or returned. Redirects after success go through `resolvePostLogin`.
 */

const error = (message: string, field?: { name: string; message: string }): FormState => ({
  status: "error",
  message,
  ...(field ? { field } : {}),
});

function loginFailure(outcome: Exclude<LoginOutcome, { status: "ok" }>): FormState {
  switch (outcome.status) {
    case "blocked":
      return error(tooManyAttempts());
    case "invalid":
      return error(INVALID_CREDENTIALS);
    case "unavailable":
      return error(UNAVAILABLE);
  }
}

async function destinationFor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: PostLoginUser,
): Promise<string> {
  const result = await resolvePostLogin(supabase, user);
  // A DB hiccup here is not a login failure: the guards decide on the next request.
  return result.status === "ok" ? result.to : HOME_PATH;
}

// ------------------------------------------------------------------------------------ sign in

/**
 * Another session, or none: the pages the browser keeps for 30 s (`staleTimes`) are of the one before and
 * must go. Next 16.4 already says so when an action changes a cookie (`addRevalidationHeader`); this call keeps
 * it true whatever happens to the cookies or to that rule.
 */
function forgetPages(): void {
  revalidatePath("/", "layout");
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse(formFields(formData));
  // A malformed email or an empty code gets the same neutral answer as a wrong one.
  if (!parsed.success) return error(INVALID_CREDENTIALS);
  const { email, code } = parsed.data;

  // The first user is created here when the typed email is the bootstrap one (create-only).
  // Known, accepted residual (code-14 REV-5): this runs BEFORE the gate, so for that one email the
  // first attempt costs an extra RPC (a timing difference) and blocked attempts still reach it.
  // Bounded to one known address while the variables exist; to be listed in the runbook (T18).
  if (isBootstrapEmail(email)) await ensureBootstrapUser().catch(() => undefined);

  const supabase = await createClient();
  const ip = clientIp(await headers());
  const outcome = await limitedPasswordLogin(supabase.auth, { email, code, ip });
  if (outcome.status !== "ok") return loginFailure(outcome);

  forgetPages();
  redirect(await destinationFor(supabase, outcome.user));
}

// ----------------------------------------------------------------------------------- sign out

/** "Esci". The drafts of the device are removed by `SignOutButton` (client) just before. */
export async function signOutAction(formData?: FormData): Promise<void> {
  const supabase = await createClient();
  // The phone alerts of this browser go while there is still a session to ask it with. Never in the way of "Esci".
  const push = formData?.get("push");
  if (typeof push === "string" && push.length <= 1000) {
    try {
      await supabase
        .rpc("push_device_remove", { p_endpoint: push })
        .abortSignal(AbortSignal.timeout(3000));
    } catch {
      // the push service will answer "gone" once the browser has dropped it
    }
  }
  try {
    // `local`: only THIS device signs out (REV-12). A temporary code set by the partner already
    // closes every session through the admin API.
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Backend unreachable: handled below, the cookies go away anyway.
  }
  // `signOut()` RETURNS an error on a network failure instead of throwing: whatever happened, the
  // session cookies are removed here, so "Esci" never leaves a live session on a shared device.
  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (name.startsWith("sb-")) store.delete(name);
  }
  forgetPages();
  redirect("/accesso");
}

// ---------------------------------------------------------------------------------- recovery

/**
 * Off: the neutral failure (the link is not even offered). Unknown (database slow or down): "try
 * again", never "off", and nothing is consumed or sent. On: null, go ahead.
 */
async function recoveryGate(): Promise<
  { refused: FormState; sender?: undefined } | { refused: null; sender: EmailSender }
> {
  // The one read of the service for this request (same for every address: the time does not depend on it);
  // its sender goes to `sendRecovery`, which does not read again.
  const service = await loadEmailService();
  if (service.state === "on") return { refused: null, sender: service.sender };
  return { refused: error(service.state === "unknown" ? UNAVAILABLE : GENERIC_FAILURE) };
}

/**
 * "Hai dimenticato il codice?" (only with emails on). Always the same answer: no enumeration, and
 * the answer never waits for the limits, the lookup or the send (ADR-0009): they run in `after()`.
 */
export async function requestRecoveryAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const gate = await recoveryGate();
  if (gate.refused) return gate.refused;
  const { sender } = gate;
  const answer: FormState = { status: "success", message: RECOVERY_SENT };
  const parsed = recoveryRequestSchema.safeParse(formFields(formData));
  if (!parsed.success) return answer;
  try {
    const ip = clientIp(await headers());
    const { email } = parsed.data;
    after(() => sendRecovery({ email, ip, sender }));
  } catch {
    // Same answer whatever happens (headers unreadable, `after` unavailable).
  }
  return answer;
}

/**
 * `/auth/conferma` (POST): the link only carries the one-time token, the page consumes it here with
 * the NEW code chosen by the person. The session created by the token is fresh, the code is then
 * set through the admin path (§4.8), exactly like a normal change, and the user signs in again.
 */
export async function confirmRecoveryAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const gate = await recoveryGate();
  if (gate.refused) return gate.refused;
  const parsed = recoveryConfirmSchema.safeParse(formFields(formData));
  if (!parsed.success) return error(RECOVERY_LINK_INVALID);
  const { tokenHash, newCode } = parsed.data;

  const early = validateAccessCode(newCode);
  if (!early.ok) return error(early.message, { name: "newCode", message: early.message });

  const supabase = await createClient();
  const verified = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
  if (verified.error || !verified.data.user?.email) {
    const kind = verified.error ? classifyDbError(verified.error) : null;
    return error(kind ? UNAVAILABLE : RECOVERY_LINK_INVALID);
  }
  const { user } = verified.data;
  const email = user.email as string;

  const policy = validateAccessCode(newCode, { email });
  if (!policy.ok) {
    await supabase.auth.signOut().catch(() => undefined);
    return error(`${policy.message} Chiedi un nuovo link.`);
  }

  const changed = await changeOwnCode(supabase, user.id, newCode);
  if (!changed.ok) {
    // Clean state: no live recovery session without a code the person could type (REV-10).
    await supabase.auth.signOut().catch(() => undefined);
    return error(changed.error === "unavailable" ? UNAVAILABLE : GENERIC_FAILURE);
  }
  await keepOnlyThisDevice(supabase, formData.get("push"));

  // The admin update closed every session of the user, this one included: sign in again.
  const relogin = await supabase.auth.signInWithPassword({ email, password: newCode });
  forgetPages();
  if (relogin.error || !relogin.data.user) redirect("/accesso");
  redirect(await destinationFor(supabase, relogin.data.user));
}

// ------------------------------------------------------------------------------ own account

type Session = { id: string; email: string };

async function currentSession(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Session | null> {
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  const email = data?.claims?.email;
  return id && typeof email === "string" ? { id, email } : null;
}

/** First/last name and label of the signed-in partner: used by the "no personal data" code rule. */
async function ownPerson(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<{ firstName: string | null; lastName: string | null; label: string | null }> {
  const { data } = await supabase
    .from("wedding_partners")
    .select("first_name,last_name,label")
    .eq("user_id", userId)
    .limit(1);
  const row = (
    data as { first_name: string | null; last_name: string | null; label: string | null }[] | null
  )?.[0];
  return {
    firstName: row?.first_name ?? null,
    lastName: row?.last_name ?? null,
    label: row?.label ?? null,
  };
}

async function checkCurrentCode(email: string, code: string): Promise<FormState | null> {
  const outcome = await verifyCurrentCode({ email, code, ip: clientIp(await headers()) });
  if (outcome.status === "ok") return null;
  if (outcome.status === "invalid") {
    return error(WRONG_CURRENT_CODE, { name: "currentCode", message: WRONG_CURRENT_CODE });
  }
  return loginFailure(outcome);
}

/** Change of the signed-in user's own code (AC56): current code first, same limiter as the login. */
export async function changeCodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const fields = formFields(formData);
  const parsed = changeCodeSchema.safeParse(fields);
  if (!parsed.success) return error(GENERIC_FAILURE);
  const { currentCode, newCode } = parsed.data;

  const supabase = await createClient();
  const session = await currentSession(supabase);
  if (!session) return error(SESSION_EXPIRED);

  const person = await ownPerson(supabase, session.id);
  const policy = validateAccessCode(newCode, { email: session.email, ...person });
  if (!policy.ok) return error(policy.message, { name: "newCode", message: policy.message });
  if (newCode === currentCode) {
    const message = "Il nuovo codice deve essere diverso da quello attuale.";
    return error(message, { name: "newCode", message });
  }

  const refused = await checkCurrentCode(session.email, currentCode);
  if (refused) return refused;

  const changed = await changeOwnCode(supabase, session.id, newCode);
  if (!changed.ok) return error(changed.error === "unavailable" ? UNAVAILABLE : GENERIC_FAILURE);
  await keepOnlyThisDevice(supabase, formData.get("push"));

  // The admin update ended the old sessions: a new one with the new code, on the cookie client.
  const relogin = await supabase.auth.signInWithPassword({
    email: session.email,
    password: newCode,
  });
  forgetPages();
  if (relogin.error || !relogin.data.user) redirect("/accesso");

  if (fields["forced"] === "1") redirect(await destinationFor(supabase, relogin.data.user));
  return { status: "success", message: "Fatto: da ora entri con il nuovo codice." };
}

/** Change of the signed-in user's own login email (AC58): twice, plus the current code. */
export async function changeEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = changeEmailSchema.safeParse(formFields(formData));
  if (!parsed.success) {
    return error("Controlla l'email: non sembra un indirizzo valido.", {
      name: "newEmail",
      message: "Controlla l'email: non sembra un indirizzo valido.",
    });
  }
  const { newEmail, newEmailConfirm, currentCode } = parsed.data;
  if (newEmail !== newEmailConfirm) {
    return error(EMAILS_DIFFER, { name: "newEmailConfirm", message: EMAILS_DIFFER });
  }

  const supabase = await createClient();
  const session = await currentSession(supabase);
  if (!session) return error(SESSION_EXPIRED);
  if (newEmail === session.email.trim().toLowerCase()) {
    return error(SAME_EMAIL, { name: "newEmail", message: SAME_EMAIL });
  }

  const refused = await checkCurrentCode(session.email, currentCode);
  if (refused) return refused;

  const person = await ownPerson(supabase, session.id);
  const changed = await changeOwnEmail(supabase, session.id, newEmail);
  if (!changed.ok) {
    if (changed.error === "email_in_use")
      return error(EMAIL_NOT_USABLE, { name: "newEmail", message: EMAIL_NOT_USABLE });
    if (changed.error === "same_email")
      return error(SAME_EMAIL, { name: "newEmail", message: SAME_EMAIL });
    return error(changed.error === "unavailable" ? UNAVAILABLE : GENERIC_FAILURE);
  }

  forgetPages();
  // Step 3: copy the Auth email to the partner row; `post-login` retries it if this fails.
  await supabase.rpc("sync_my_email").then(
    () => undefined,
    () => undefined,
  );
  // New claims (the JWT still carries the old address until refreshed).
  await supabase.auth.refreshSession().catch(() => undefined);

  const service = await loadEmailService();
  if (service.state === "on" && changed.oldEmail) {
    try {
      const rendered = renderEmailChangedNotice({
        recipientName: displayName(person, "a te"),
        loginUrl: `${readSiteUrl()}/accesso`,
        themeId: await getActiveThemeId(),
      });
      await service.sender.send({ to: changed.oldEmail, ...rendered });
    } catch {
      // The notice is best effort: the change itself is done.
    }
  }
  return { status: "success", message: "Fatto: da ora entri con la nuova email." };
}
