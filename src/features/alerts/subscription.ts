/**
 * The alerts of this browser, seen from the app (FEAT-2026-039). The service worker is the one of the wedding day
 * (`public/sw.js`): switching one of the two off never takes it away from the other. Nothing here throws, except
 * `subscribeHere`.
 */
import { copyState } from "@/features/day/device-copy";
import type { Browser } from "./device";

const WORKER = "/sw.js";
/**
 * Set while the alerts are on here: a subscription that vanishes is then a fault, not a choice. It holds the id
 * of this browser's row, so that switching on again takes the old one away.
 */
export const ALERTS_FLAG = "r2y-avvisi";

export interface Subscribed {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

export function readBrowser(): Browser {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    touchPoints: navigator.maxTouchPoints,
    standalone:
      (navigator as { standalone?: boolean }).standalone === true ||
      window.matchMedia?.("(display-mode: standalone)").matches === true,
    canPush:
      Boolean(navigator.serviceWorker) && "PushManager" in window && "Notification" in window,
    permission: "Notification" in window ? Notification.permission : "default",
  };
}

export function rememberedDevice(): string | null {
  try {
    return window.localStorage.getItem(ALERTS_FLAG);
  } catch {
    return null;
  }
}

export function rememberAlerts(device: string | null): void {
  try {
    if (device) window.localStorage.setItem(ALERTS_FLAG, device);
    else window.localStorage.removeItem(ALERTS_FLAG);
  } catch {
    // blocked storage: a lost subscription then reads as "off"
  }
}

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  return navigator.serviceWorker?.getRegistration?.("/");
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  try {
    return (await (await registration())?.pushManager?.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
  const text = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
};

const toBase64Url = (value: ArrayBuffer | null): string =>
  value
    ? btoa(String.fromCharCode(...new Uint8Array(value)))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "")
    : "";

export function describe(subscription: PushSubscription): Subscribed {
  return {
    endpoint: subscription.endpoint,
    p256dh: toBase64Url(subscription.getKey("p256dh")),
    auth: toBase64Url(subscription.getKey("auth")),
  };
}

/**
 * A subscription for our key. The permission must already have been asked, in the tap itself. `fresh` drops
 * the old one first (the "Riaccendi" button).
 */
export async function subscribeHere(publicKey: string, fresh = false): Promise<Subscribed> {
  await navigator.serviceWorker.register(WORKER, { scope: "/", updateViaCache: "none" });
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = fromBase64Url(publicKey);
  let subscription = await pushManager.getSubscription();
  const theirs = subscription?.options?.applicationServerKey;
  if (subscription && (fresh || (theirs && toBase64Url(theirs) !== publicKey))) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  return describe(subscription);
}

/** Stops the alerts of this browser: the switch, "Esci", a session that ended. */
export async function forgetAlerts(): Promise<void> {
  try {
    rememberAlerts(null);
    const worker = await registration();
    const subscription = await worker?.pushManager?.getSubscription();
    if (!worker || !subscription) return;
    await subscription.unsubscribe();
    // the copy of the wedding day needs the worker too
    if (!(await copyState()).on) await worker.unregister();
  } catch {
    // the server drops the device anyway: the push service then answers "gone"
  }
}

/** The alerts already on the screen go once the app is open. */
export async function closeShownAlerts(): Promise<void> {
  try {
    const shown = await (await registration())?.getNotifications?.();
    shown?.forEach((notification) => notification.close());
  } catch {
    // nothing to close
  }
}
