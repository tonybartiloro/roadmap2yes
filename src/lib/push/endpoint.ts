/**
 * The addresses the server may call to reach a phone (ADR-0022): the push services of Apple, Google, Mozilla and
 * Microsoft, over https, with no port and no name or password in the address. The database has the same rule.
 */
const EXACT = ["fcm.googleapis.com"];
const SUFFIXES = [".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"];
const MAX_LENGTH = 1000;

export function allowedEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_LENGTH || !/^https:\/\/[!-~]+$/.test(value)) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  // the host as written must be the host called: no user info, port or odd spelling in between
  if (url.username || url.password || url.port || !value.startsWith(`https://${url.hostname}/`)) {
    return false;
  }
  return EXACT.includes(url.hostname) || SUFFIXES.some((suffix) => url.hostname.endsWith(suffix));
}
