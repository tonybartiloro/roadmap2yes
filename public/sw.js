/*
 * The service worker of roadmap2yes (FEAT-2026-039). It keeps ONE document, the page of the wedding day, on a
 * phone where the couple switched that on, and answers only two page openings: `/giorno` and `/`. Everything else
 * (guests' pages, photo upload, actions, files) goes to the network as if this file did not exist.
 * It also shows the phone alerts, where the couple switched them on (ADR-0022): `push` and `notificationclick`.
 * To withdraw it, publish `docs/technical/sw-vuoto.js` under this name (runbook).
 */
const CACHE = "r2y-giorno-v1";
const PAGE = "/giorno";
/** Present = the person switched the copy on, on this phone. */
const ON = "/__giorno/on";
const NETWORK_MS = 3000;
const HOME_ON_THE_DAY_MS = 4000;
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const DAYS_AFTER = 3;

/** Grows at every "forget": a save started before it does not write. */
let generation = 0;
/** Set when "/" gives up on the network: the page asked right after is the copy, at once. */
let straightUntil = 0;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const rome = (at) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);

async function forget() {
  generation += 1;
  await caches.delete(CACHE);
}

async function isOn() {
  return (await caches.has(CACHE)) && Boolean(await (await caches.open(CACHE)).match(ON));
}

function expired(response) {
  const saved = Number(response.headers.get("X-R2Y-Saved"));
  if (!(Date.now() - saved < KEEP_MS)) return true;
  const day = response.headers.get("X-R2Y-Day");
  if (!day) return false;
  const last = new Date(Date.parse(`${day}T12:00:00Z`) + DAYS_AFTER * 86400000);
  return rome(Date.now()) > last.toISOString().slice(0, 10);
}

/** The kept page, or nothing. An old one is wiped on the way. */
async function copy() {
  if (!(await isOn())) return null;
  const kept = await (await caches.open(CACHE)).match(PAGE, { ignoreVary: true });
  if (!kept) return null;
  if (!expired(kept)) return kept;
  await forget();
  return null;
}

const complete = (response) =>
  response.status === 200 && response.headers.get("X-R2Y-Giorno") === "ok";

/** Keeps a full answer, wipes on "no". Anything else never touches the copy. */
async function take(response, asked) {
  if (response.headers.get("X-R2Y-Giorno") === "no") return forget();
  if (!complete(response) || asked !== generation || !(await isOn())) return;
  const headers = new Headers(response.headers);
  headers.set("X-R2Y-Saved", String(Date.now()));
  const body = await response.blob();
  const cache = await caches.open(CACHE);
  await cache.put(PAGE, new Response(body, { status: 200, headers }));
  if (asked !== generation) await caches.delete(CACHE);
}

const later = (ms) => new Promise((resolve) => setTimeout(() => resolve(null), ms));

/** `back`: a way to the kept page, only where the person asked for the app and there is one. */
function offline(back) {
  return new Response(
    `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>Siete senza rete</title><style>body{margin:0;padding:48px 24px;font:18px/1.5 system-ui,sans-serif;text-align:center}h1{font-size:28px}a{display:inline-block;min-height:48px;padding:12px 28px;border:1px solid;border-radius:999px;color:inherit;font-weight:700;text-decoration:none}</style></head><body><h1>Siete senza rete</h1><p>Appena torna il segnale, riprovate.</p><p><a href="">Riprova</a></p>${back ? `<p><a href="${PAGE}">Pagina del giorno</a></p>` : ""}</body></html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

/** `/giorno`: the network for 3 seconds, then the copy. */
async function dayPage(event) {
  const asked = generation;
  const kept = await copy().catch(() => null);
  if (kept && Date.now() < straightUntil) {
    straightUntil = 0;
    return kept;
  }
  const network = fetch(event.request).then(async (response) => {
    // a copy that cannot be written (quota, storage) never spoils the answer
    await take(response.clone(), asked).catch(() => undefined);
    return response;
  });
  if (!kept) return network.catch(() => offline());
  event.waitUntil(network.catch(() => undefined));
  const first = await Promise.race([network.catch(() => null), later(NETWORK_MS)]);
  if (!first) return kept;
  // a redirect (sign in) and a refusal are answers; a partial page, an error or the pause page are not
  if (first.type === "opaqueredirect" || complete(first)) return first;
  return first.headers.get("X-R2Y-Giorno") === "no" ? first : kept;
}

/** The Home asked by the app or by the page itself ("Torna all'app"), not opened from outside. */
const fromInside = (request) =>
  new URL(request.url).searchParams.has("app") ||
  String(request.referrer).startsWith(`${self.location.origin}/`);

function isTheDay(kept) {
  const [from, until] = String(kept.headers.get("X-R2Y-The-Day")).split("-").map(Number);
  return Date.now() >= from && Date.now() < until;
}

/** `/`: the app as usual. Opened from outside without network, or too slow on the day, the kept page instead. */
async function home(event) {
  const network = fetch(event.request);
  const kept = await copy().catch(() => null);
  if (!kept) return network.catch(() => offline());
  // an explicit wish for the app waits for it, and is never sent back to the page it came from
  if (fromInside(event.request)) return network.catch(() => offline(true));
  const toCopy = () => {
    straightUntil = Date.now() + 5000;
    return Response.redirect(new URL(PAGE, self.location.origin).href, 302);
  };
  if (!isTheDay(kept)) return network.catch(toCopy);
  event.waitUntil(network.catch(() => undefined));
  const first = await Promise.race([network.catch(() => null), later(HOME_ON_THE_DAY_MS)]);
  return first ?? toCopy();
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === PAGE) event.respondWith(dayPage(event));
  else if (url.pathname === "/") event.respondWith(home(event));
});

/** "keep" switches the copy on and saves; "refresh" saves only where it is on. */
async function save(switchOn) {
  const asked = generation;
  if (switchOn) await (await caches.open(CACHE)).put(ON, new Response(""));
  if (!(await isOn())) return false;
  const response = await fetch(PAGE, {
    cache: "no-store",
    credentials: "same-origin",
    redirect: "manual",
  });
  const ok = complete(response);
  await take(response, asked);
  const saved = ok && Boolean(await copy());
  // nothing to keep yet: the switch stays off
  if (switchOn && !saved && !(await copy())) await forget();
  return saved;
}

self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  const work =
    type === "forget"
      ? forget().then(() => true)
      : type === "keep" || type === "refresh"
        ? save(type === "keep")
        : null;
  if (!work) return;
  const port = event.ports[0];
  event.waitUntil(
    work.then(
      (ok) => port && port.postMessage({ ok }),
      () => port && port.postMessage({ ok: false }),
    ),
  );
});

/* ---- phone alerts ---------------------------------------------------------------------------------------- */

/** The only two places a tap on an alert can lead to. */
const ALERT_PATHS = ["/invitati", "/altro/avvisi"];

function alertOf(data) {
  const fallback = { title: "È arrivata una risposta", path: ALERT_PATHS[0], tag: "r2y-risposte" };
  try {
    const { notification } = data.json();
    const path = new URL(notification.navigate, self.location.origin).pathname;
    return {
      title: String(notification.title || fallback.title),
      path: ALERT_PATHS.includes(path) ? path : fallback.path,
      tag: String(notification.tag || fallback.tag),
    };
  } catch {
    return fallback;
  }
}

// Something is always shown, also for a message that cannot be read: an iPhone takes the alerts away from an app
// that receives one in silence.
self.addEventListener("push", (event) => {
  const { title, path, tag } = alertOf(event.data);
  event.waitUntil(
    self.registration.showNotification(title, {
      tag,
      renotify: true,
      lang: "it",
      icon: "/icons/icon-192.png",
      data: { path },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const asked = event.notification.data && event.notification.data.path;
  const path = ALERT_PATHS.includes(asked) ? asked : ALERT_PATHS[0];
  const url = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window" });
      // a window of the app that this worker controls; never a guest's page
      const open = windows.find((w) => !/^\/(rsvp|foto)\//.test(new URL(w.url).pathname));
      if (open) {
        try {
          await open.focus();
          if (new URL(open.url).pathname !== path) await open.navigate(url);
          return;
        } catch {
          // not ours to move: a new window
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
