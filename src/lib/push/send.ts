import "server-only";
import { TLSSocket } from "node:tls";
import { encryptMessage, vapidAuthorization, type VapidKeys } from "./encrypt";
import { allowedEndpoint } from "./endpoint";
import { openRequest } from "./transport";

/** How one send ended (ADR-0022): `retry` = still to say, `refused` = the phone has to be switched on again. */
export type SendOutcome = "sent" | "gone" | "retry" | "refused";

export const SEND_TIMEOUT_MS = 5000;

export interface Delivery {
  readonly endpoint: string;
  readonly p256dh: Buffer;
  readonly auth: Buffer;
  readonly keys: VapidKeys;
  readonly subject: string;
  /** Same topic = a phone that was off finds only the last one. */
  readonly topic: string;
  readonly payload: string;
}

function ofStatus(status: number): SendOutcome {
  if (status >= 200 && status < 300) return "sent";
  if (status === 404 || status === 410) return "gone";
  if (status === 429 || status >= 500) return "retry";
  return "refused";
}

/** Never throws; logs a code only, never the address or the text. */
export async function sendPush(
  delivery: Delivery,
  timeoutMs: number = SEND_TIMEOUT_MS,
): Promise<SendOutcome> {
  const done = (outcome: SendOutcome, code: string): SendOutcome => {
    if (code !== "ok") console.error(`[push] ${code}`);
    return outcome;
  };
  // checked again here: nothing is ever sent elsewhere, whatever the row says
  if (!allowedEndpoint(delivery.endpoint)) return done("gone", "bad_address");
  let body: Buffer;
  let headers: Record<string, string>;
  try {
    body = encryptMessage(Buffer.from(delivery.payload, "utf8"), delivery);
    headers = {
      Authorization: vapidAuthorization(delivery),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "Content-Length": String(body.length),
      TTL: "86400",
      Urgency: "normal",
      Topic: delivery.topic,
    };
  } catch {
    return done("refused", "bad_keys");
  }
  return new Promise<SendOutcome>((resolve) => {
    let connected = false;
    let settled = false;
    const finish = (outcome: SendOutcome, code: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(done(outcome, code));
    };
    // opened and silent counts as said: better to lose one than to send it twice
    const lost = (code: string) =>
      finish(connected ? "sent" : "retry", connected ? code : "unreachable");
    const timer = setTimeout(() => {
      lost("timeout");
      request?.destroy();
    }, timeoutMs);
    let request: ReturnType<typeof openRequest> | undefined;
    try {
      request = openRequest(delivery.endpoint, { method: "POST", headers }, (response) => {
        const status = response.statusCode ?? 0;
        response.resume();
        response.on("error", () => undefined);
        const outcome = ofStatus(status);
        finish(outcome, outcome === "sent" ? "ok" : outcome === "gone" ? "gone" : `http_${status}`);
      });
      request.on("socket", (socket) => {
        socket.once(socket instanceof TLSSocket ? "secureConnect" : "connect", () => {
          connected = true;
        });
      });
      request.on("error", () => lost("reset"));
      request.end(body);
    } catch {
      finish("retry", "unreachable");
    }
  });
}
