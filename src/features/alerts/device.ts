/**
 * What kind of phone or computer this is, and whether it can have alerts (FEAT-2026-039). Pure: everything it needs
 * comes in as a value.
 */
export type DeviceKind = "iPhone" | "iPad" | "Android" | "Mac" | "Windows" | "Computer";

export interface Browser {
  readonly userAgent: string;
  readonly platform: string;
  readonly touchPoints: number;
  /** Opened from the Home screen, as an app. */
  readonly standalone: boolean;
  /** Service worker, push and notifications are all there. */
  readonly canPush: boolean;
  readonly permission: "default" | "granted" | "denied";
}

export function deviceKind(b: Pick<Browser, "userAgent" | "platform" | "touchPoints">): DeviceKind {
  if (/iPhone|iPod/.test(b.userAgent)) return "iPhone";
  if (/iPad/.test(b.userAgent) || (b.platform === "MacIntel" && b.touchPoints > 1)) return "iPad";
  if (/Android/.test(b.userAgent)) return "Android";
  if (/Macintosh|Mac OS X/.test(b.userAgent)) return "Mac";
  if (/Windows/.test(b.userAgent)) return "Windows";
  return "Computer";
}

export const isPhoneOrTablet = (kind: DeviceKind) =>
  kind === "iPhone" || kind === "iPad" || kind === "Android";

/** "questo telefono", "questo iPad", "questo computer". */
export function thisDevice(kind: DeviceKind): string {
  if (kind === "iPad") return "iPad";
  return isPhoneOrTablet(kind) ? "telefono" : "computer";
}

export function deviceName(kind: string): string {
  if (kind === "Android") return "Telefono Android";
  if (kind === "Windows") return "Computer Windows";
  return kind;
}

/** iOS 16.4 brought alerts to the apps of the Home screen; an unknown version counts as new. */
function oldApple(userAgent: string): boolean {
  const version =
    /OS (\d+)[_.](\d+)[^)]*like Mac/.exec(userAgent) ?? /Version\/(\d+)\.(\d+)/.exec(userAgent);
  if (!version) return false;
  const [major, minor] = [Number(version[1]), Number(version[2])];
  return major < 16 || (major === 16 && minor < 4);
}

/**
 * - `install`: iPhone or iPad in the browser: the app has to be added to the Home screen first;
 * - `old`: an iOS from before alerts; `unsupported`: a browser without them;
 * - `denied`: refused once, only the settings of the phone give it back;
 * - `available`: they can be switched on.
 */
export type Possibility = "install" | "old" | "unsupported" | "denied" | "available";

export function possibility(b: Browser): Possibility {
  const kind = deviceKind(b);
  if (kind === "iPhone" || kind === "iPad") {
    if (oldApple(b.userAgent)) return "old";
    if (!b.standalone) return "install";
  }
  if (!b.canPush) return "unsupported";
  return b.permission === "denied" ? "denied" : "available";
}
