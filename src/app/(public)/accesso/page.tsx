import type { Metadata } from "next";
import { connection } from "next/server";
import { PublicShell } from "@/components/PublicShell";
import { emailNotOff } from "@/components/email-status";
import { loadEmailState } from "@/lib/email";
import { LoginForm } from "@/features/auth/LoginForm";
import { ForgetDayCopy } from "@/features/day/ForgetDayCopy";

export const metadata: Metadata = {
  title: "Entra",
  robots: { index: false, follow: false },
};

/**
 * The recovery action (`requestRecoveryAction`) hosts here and runs its limits, lookup and send in
 * `after()` (ADR-0009), which lives as long as the function: its own limit is 20 s. A server action
 * takes the `maxDuration` of the page that uses it (Next docs, `maxDuration.md`: "set the maxDuration
 * at the page level to change the default timeout of all Server Actions used on the page"), so it is
 * set here, as in the cron route. 60 s is the same value the cron route already uses and the highest
 * a non-Fluid Hobby function may have (Vercel limits: not in the Next docs, confirm in the runbook).
 */
export const maxDuration = 60;

/**
 * Login (design §3.1, AC54): email + access code, works without any email provider. The email state is
 * read per request (`loadEmailState()`), so "Hai dimenticato il codice?" is right. Only a real `off`
 * hides it: with the database slow or down (`unknown`) it stays, and the action asks to try again.
 */
export default async function AccessPage() {
  await connection();
  return (
    <PublicShell>
      <ForgetDayCopy />
      <h1 className="font-heading text-page mb-6">Entra in roadmap2yes</h1>
      <LoginForm emailEnabled={emailNotOff(await loadEmailState())} />
    </PublicShell>
  );
}
