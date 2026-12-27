import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

function supabaseOrigin(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * NOTE: `connect-src` uses the Supabase origin known at BUILD time; a runtime override of the
 * backend URL (e.g. the e2e `degraded` server) leaves it stale. Harmless: that server never
 * reaches a working backend anyway.
 * Base CSP (plan §4.7): no nonce in R1 (follow-up in ADR-0001), so inline scripts/styles that
 * Next.js emits are allowed; everything else is same-origin, plus the Supabase API for the browser
 * client. `frame-ancestors 'none'` forbids embedding.
 */
function contentSecurityPolicy(
  options: { services?: boolean; media?: "local" | "far" } = {},
): string {
  const supabase = supabaseOrigin();
  const connect = [
    "'self'",
    ...(supabase ? [supabase] : []),
    ...(options.services ? SERVICE_ORIGINS : []),
    ...(isDev ? ["ws:", "http:"] : []),
  ];
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    // A video picked on the phone is read from memory to make its still picture; in the gallery one is joined
    // there from its pieces, or (guests' page only) plays from Backblaze or Cloudflare on a signed address.
    ...(options.media
      ? [
          ["media-src 'self' blob:", ...(options.media === "far" ? FAR_VIDEO_ORIGINS : [])].join(
            " ",
          ),
        ]
      : []),
    "font-src 'self' data:",
    `connect-src ${connect.join(" ")}`,
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Only on Vercel: local/e2e servers talk plain http to 127.0.0.1.
    ...(process.env.VERCEL ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

// `Referrer-Policy` is set in src/proxy.ts (no-referrer on /invito/*, /auth/*, /email/* and on the
// RSVP neutral 404 and 429; same-origin on the RSVP form page /rsvp/*; strict-origin-when-cross-origin
// elsewhere) so the value is never duplicated here.
const securityHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Content-Security-Policy", value: contentSecurityPolicy() },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

/**
 * Where the browser sends and reads photos and videos (ADR-0017): Google Drive, Backblaze and Cloudflare R2.
 * Allowed only on the guests' page, the connection check and the couple's "Scarica tutto"; each must be opened as
 * a full document, because the policy belongs to the document.
 */
const FAR_VIDEO_ORIGINS = ["https://*.backblazeb2.com", "https://*.r2.cloudflarestorage.com"];
const SERVICE_ORIGINS = ["https://www.googleapis.com", ...FAR_VIDEO_ORIGINS];
const SERVICE_SOURCES = [
  { source: "/foto/:path*", media: "far" },
  { source: "/altro/foto-ospiti/prova", media: "local" },
  { source: "/invitati/foto/scarica", media: undefined },
] as const;

// The Guide reads docs/functional at request time; nothing imports those files, so tracing must
// be told to ship them with the serverless functions of both routes (index and catch-all).
const guideDocs = ["./docs/functional/**/*.md"];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // `next dev` prints the arguments of server actions: the email password would end up in the terminal (ADR-0010).
  logging: { serverFunctions: false },
  outputFileTracingIncludes: { "/guida": guideDocs, "/guida/*": guideDocs },
  // A page just visited or prepared stays 30 s in the browser's memory (30 s is the least Next allows for
  // `static`, which also covers the pages prepared on touch). Every write clears it: a server action that calls
  // `revalidatePath`, or `router.refresh()`. A new write must do one of the two.
  experimental: { staleTimes: { dynamic: 30, static: 30 } },
  async headers() {
    // A later rule with the same key wins (Next docs, headers).
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker is checked against the server at every use (ADR-0021).
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      ...SERVICE_SOURCES.map(({ source, media }) => ({
        source,
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy({ services: true, media }),
          },
        ],
      })),
    ];
  },
};

// The page of the wedding day carries its own two faces: the files must travel with the route.
nextConfig.outputFileTracingIncludes = {
  ...nextConfig.outputFileTracingIncludes,
  "/giorno": [
    "./src/themes/files/cormorant-garamond-600-*.woff2",
    "./src/themes/files/figtree-variable-*.woff2",
  ],
};

export default nextConfig;
