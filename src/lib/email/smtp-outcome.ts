import type { EmailOutcome } from "./types";

/** The fields nodemailer puts on its errors (tested against a fake server, not only against this type). */
export type SmtpError = {
  code?: unknown;
  /** The system error under `code: "ESOCKET"`. */
  originalCode?: unknown;
  timeoutType?: unknown;
  responseCode?: unknown;
  /** The server's answer. Only the codes at its start are read: the words can quote an address. */
  response?: unknown;
};

/** The connection never got as far as the message: nothing can have been sent. */
const NEVER_CONNECTED = new Set(["ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "ENOTFOUND", "EAI_AGAIN"]);
const BEFORE_MESSAGE = new Set(["CONNECTION_TIMEOUT", "GREETING_TIMEOUT"]);

export function neverSent(error: SmtpError | null): boolean {
  return (
    error?.code === "EDNS" ||
    error?.code === "ETLS" ||
    NEVER_CONNECTED.has(String(error?.originalCode)) ||
    BEFORE_MESSAGE.has(String(error?.timeoutType))
  );
}

/** "5.4.5" from "550-5.4.5 Daily user sending limit exceeded...", or null. */
function enhancedCode(response: unknown): string | null {
  if (typeof response !== "string") return null;
  return /^[245]\d\d[ -]([245]\.\d{1,3}\.\d{1,3})(?!\S)/.exec(response)?.[1] ?? null;
}

/**
 * Did Gmail refuse the saved password? 535 (5.7.8 "Username and Password not accepted") and 534 (5.7.9
 * "Application-specific password required") do. 534 5.7.14 does not: Google's list says only "Please log in through
 * your web browser and then try again", so the same password can work again and must not be marked (SEC4-6).
 */
export function passwordRefused(error: SmtpError | null): boolean {
  if (error?.code !== "EAUTH") return false;
  if (error.responseCode === 535) return true;
  return error.responseCode === 534 && enhancedCode(error.response) !== "5.7.14";
}

/**
 * An SMTP failure as an outcome. Any 4xx or 5xx answer means the server refused the message, at whatever step:
 * it did not leave. Codes from Google's list (support.google.com/a/answer/3726730, read on 2026-12-23).
 */
export function smtpOutcome(thrown: unknown, transport: "gmail" | "smtp"): EmailOutcome {
  const error = (typeof thrown === "object" ? thrown : null) as SmtpError | null;
  const status = typeof error?.responseCode === "number" ? error.responseCode : null;
  const refused = status !== null && status >= 400 && status < 600;

  if (!refused) {
    // A login that failed without an answer comes before the message, like a connection never opened.
    if (error?.code === "EAUTH") return { status: "failed", reason: "connection", code: `${transport}_auth_unclear` };
    if (neverSent(error)) return { status: "failed", reason: "connection", code: `${transport}_network_error` };
    return { status: "uncertain", code: `${transport}_outcome_unknown` };
  }

  const enhanced = enhancedCode(error?.response);
  const code = `${transport}_smtp_${status}${enhanced ? `_${enhanced.replaceAll(".", "_")}` : ""}`;
  if (error?.code === "EAUTH") {
    // 454: too many logins. The next person's would be one more.
    if (status < 500) return { status: "stop", reason: "limit", code };
    return {
      status: "stop",
      reason: "configuration",
      // The code that marks the saved password as refused, by the same rule as every other email.
      code: transport === "gmail" && passwordRefused(error) ? "gmail_auth_failed" : code,
    };
  }
  // 5.4.5: daily limit. x.7.28: "unusual rate of email".
  if (enhanced === "5.4.5" || /^[45]\.7\.28$/.test(enhanced ?? "")) return { status: "stop", reason: "limit", code };
  // 530: not signed in. 550 5.7.0: sending denied or account suspended. 5.1.7 and 5.1.8: OUR address is wrong.
  if (status === 530 || (status === 550 && enhanced === "5.7.0") || enhanced === "5.1.7" || enhanced === "5.1.8") {
    return { status: "stop", reason: "configuration", code };
  }
  if (enhanced?.startsWith("5.1.") || enhanced === "5.2.1") return { status: "failed", reason: "address", code };
  return { status: "failed", reason: status < 500 ? "later" : "refused", code };
}
