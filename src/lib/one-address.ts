import { readSiteUrl, type Env } from "./app-config";

/**
 * Vercel answers for the same app on several `*.vercel.app` names. Sessions, cookies and Google's way back belong
 * to one of them only, so in production a page opened on another name goes to `readSiteUrl()`, same path.
 * Returns where to go, or null to stay:
 * - the address of one deployment (`VERCEL_URL`) stays, to check a release;
 * - names that are not Vercel's stay: a custom domain has its own redirects, and two of them could loop;
 * - `/api`, writes and the parts Next asks for from an open page stay: only page loads move. Next hides its own
 *   `rsc` header from the proxy, so the browser's `sec-fetch-dest` tells them apart.
 */
export function rightAddress(
  request: { method: string; headers: Headers; nextUrl: { pathname: string; search: string } },
  env: Env = process.env,
): URL | null {
  if (env["VERCEL_ENV"] !== "production") return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const { pathname, search } = request.nextUrl;
  if (pathname === "/api" || pathname.startsWith("/api/")) return null;
  const asks = request.headers.get("sec-fetch-dest");
  if (asks && asks !== "document") return null;
  const host = request.headers.get("host")?.toLowerCase();
  if (!host?.endsWith(".vercel.app") || host === env["VERCEL_URL"]?.trim().toLowerCase())
    return null;
  let site: URL;
  try {
    site = new URL(readSiteUrl(env));
  } catch {
    return null; // a wrong setting must not take every page down
  }
  if (host === site.host) return null;
  // Set on a fixed origin: a path like `//other` can never change the host.
  site.pathname = pathname;
  site.search = search;
  return site;
}
