import type { EmailServiceState } from "@/lib/email";

/**
 * The service is set up but sends nothing and the couple must act: the provider refused the saved
 * credentials (state is `off` then), or the saved secret cannot be read (BR19). Home says it and links
 * to the page. Never true for `unknown`.
 */
export function emailHasFault(info: Pick<EmailServiceState, "problem">): boolean {
  return (
    info.problem === "access_refused" ||
    info.problem === "secret_unreadable" ||
    info.problem === "secret_key_missing"
  );
}

/**
 * True unless the state is a real `off`: so also true for `unknown` (database slow or down), which
 * must never be shown as "off". Pages use it to decide whether to show the email options.
 */
export function emailNotOff(info: Pick<EmailServiceState, "state">): boolean {
  return info.state !== "off";
}
