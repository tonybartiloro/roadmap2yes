import { plural } from "@/components/format";
import { APP_NAME } from "@/components/app-name";
import {
  clockText,
  contacts,
  frameAt,
  frames,
  seating,
  stampText,
  timedMoments,
  type Contact,
  type Frame,
  type Seated,
  type TimedMoment,
} from "@/domain/day";
import { escapeHtml as e } from "@/lib/email/escape";
import { parsePlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { generateThemesCss } from "@/themes/css";
import type { Theme } from "@/themes/types";
import type { DayData } from "./data";
import { DAY_SCRIPT, HEAD_SCRIPT } from "./script";
import { DAY_STYLE } from "./style";

/** The whole page in one document: data, style and script travel together, so a kept copy cannot break. */

export interface DayFonts {
  /** base64 of the two faces of the headings. */
  readonly latin: string;
  readonly latinExt: string;
}

const TITLE = "Il giorno del matrimonio";

const face = (data: string, range: string) =>
  data
    ? `@font-face{font-family:"R2Y Heading";font-weight:600;font-display:swap;src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${range}}`
    : "";

export function longDay(date: PlainDate): string {
  const { year, month, day } = parsePlainDate(date);
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(Date.UTC(year, month - 1, day));
}

/** A link into the app: it needs the network, so without it it is not there. */
const appLink = (href: string, text: string) => `<a class="net-only" href="${href}">${e(text)}</a>`;

const line = (text: string, link = "") =>
  `<p class="muted">${e(text)}${link ? ` ${link}` : ""}</p>`;

const failed = () => line("Non è stato possibile leggere questa parte.");

function section(id: string, title: string, body: string): string {
  return `<section class="card" id="${id}" tabindex="-1" aria-labelledby="h-${id}"><h2 id="h-${id}">${title}</h2>${body}</section>`;
}

function frameHtml(frame: Frame, shown: boolean): string {
  return `<div data-from="${frame.from}"${shown ? "" : " hidden"}>${
    frame.kicker ? `<p class="kicker">${e(frame.kicker)}</p>` : ""
  }<p class="big">${e(frame.title)}</p>${
    frame.detail ? `<p class="detail">${e(frame.detail)}</p>` : ""
  }${frame.countdownTo ? `<p class="then" data-at="${frame.countdownTo}"></p>` : ""}${
    frame.next
      ? `<p class="then"><span data-at="${frame.next.at}">Poi</span><b>${e(frame.next.text)}</b></p>`
      : ""
  }</div>`;
}

function nowCard(data: DayData, now: Date): string {
  const moments = data.moments.status === "ok" ? data.moments.data : [];
  const all = frames(data.dateState, data.date, moments, now);
  if (all.length === 0) {
    return `<div class="card now"><p class="big">Scegliete la data</p><p>${appLink("/scelte/date", "Aprite la scelta della data")}</p></div>`;
  }
  const current = frameAt(all, now.getTime());
  return `<div class="card now" aria-live="polite">${all.map((f, i) => frameHtml(f, i === current)).join("")}</div>`;
}

function momentHtml(moment: TimedMoment, now: Date): string {
  const timed = moment.pastFrom !== null;
  const past = timed && moment.pastFrom! <= now.getTime();
  const attrs = timed ? ` data-past-from="${moment.pastFrom}" data-start="${moment.at}"` : "";
  return `<li class="moment${past ? " past" : ""}"${attrs}><time>${clockText(moment.starts)}</time><div><h3>${e(moment.title)}${
    moment.audience === "party" ? `<span class="chip">Solo party</span>` : ""
  }</h3>${moment.place ? `<p>${e(moment.place)}</p>` : ""}${
    moment.note ? `<p class="note">${e(moment.note)}</p>` : ""
  }</div></li>`;
}

function programme(data: DayData, now: Date): string {
  const title = "Programma";
  if (data.moments.status === "hidden") return "";
  if (data.moments.status === "failed") return section("programma", title, failed());
  const list = timedMoments(data.dateState, data.date, data.moments.data);
  if (list.length === 0) {
    return section(
      "programma",
      title,
      line("Nessun momento scritto.", appLink("/invitati/programma", "Scrivete il programma")),
    );
  }
  const items = (some: TimedMoment[]) => `<ol>${some.map((m) => momentHtml(m, now)).join("")}</ol>`;
  const day = list.filter((m) => !m.afterMidnight);
  const night = list.filter((m) => m.afterMidnight);
  return section(
    "programma",
    title,
    `${day.length ? items(day) : ""}${night.length ? `<h3 class="sub">Dopo mezzanotte</h3>${items(night)}` : ""}`,
  );
}

function contactHtml(c: Contact): string {
  const who = [c.person, c.phone].filter(Boolean).join(" · ");
  return `<li class="contact"><div>${c.category ? `<p class="kicker">${e(c.category)}</p>` : ""}<h3>${e(c.name)}</h3>${
    who ? `<p class="muted num">${e(who)}</p>` : ""
  }</div><div class="call"><a class="tel" href="${e(c.tel!)}" aria-label="${e(`Chiama ${c.name}`)}">Chiama</a>${
    c.chat
      ? `<a class="wa" href="https://wa.me/${e(c.chat)}" target="_blank" rel="noopener noreferrer" aria-label="${e(`WhatsApp, scrivi a ${c.name}`)}">WhatsApp</a>`
      : ""
  }</div></li>`;
}

function numbers(data: DayData): string {
  const title = "Numeri";
  if (data.suppliers.status === "hidden") return "";
  if (data.suppliers.status === "failed") return section("numeri", title, failed());
  const { call, missing } = contacts(data.suppliers.data);
  if (call.length + missing.length === 0) {
    return section(
      "numeri",
      title,
      line("Nessun fornitore.", appLink("/budget/fornitori", "Aggiungete un fornitore")),
    );
  }
  return section(
    "numeri",
    title,
    `${call.length ? `<ul>${call.map(contactHtml).join("")}</ul>` : ""}${
      missing.length
        ? `<h3 class="sub">Senza numero</h3><ul>${missing
            .map(
              (c) =>
                `<li>${e(c.name)}${c.category ? ` <span class="muted">· ${e(c.category)}</span>` : ""} ${appLink(`/budget/fornitori/${e(c.id)}`, "Aggiungi")}</li>`,
            )
            .join("")}</ul>`
        : ""
    }`,
  );
}

function group(name: string, people: Seated[], where: (p: Seated) => string): string {
  if (people.length === 0) return "";
  return `<details><summary><b>${e(name)}</b><span>${plural(people.length, "persona", "persone")}</span></summary><ul class="seats">${people
    .map(
      (p) =>
        `<li data-who="${e(p.name)}" data-where="${e(where(p))}"><span class="seat">${p.seat ?? ""}</span><span>${e(p.name)}</span>${
          p.pending ? `<span class="wait">in attesa</span>` : "<span></span>"
        }</li>`,
    )
    .join("")}</ul></details>`;
}

function tables(data: DayData): string {
  const title = "Tavoli";
  if (data.guests.status === "hidden") return "";
  if (data.guests.status === "failed") return section("tavoli", title, failed());
  const seats = seating(data.guests.data.tables, data.guests.data.people);
  const waiting = (p: Seated) => (p.pending ? " (in attesa)" : "");
  const groups = [
    ...seats.tables.map((t) =>
      group(t.name, t.people, (p) =>
        [t.name, p.seat ? `posto ${p.seat}` : null].filter(Boolean).join(", ").concat(waiting(p)),
      ),
    ),
    group("Senza tavolo", seats.unplaced, (p) => `Senza tavolo${waiting(p)}`),
    group("Solo al party", seats.party, (p) => `Solo al party, senza posto${waiting(p)}`),
  ].join("");
  const toTables = appLink("/invitati?vista=tavoli", "Disponete i tavoli");
  if (!groups) return section("tavoli", title, line("Nessun invitato a tavola.", toTables));
  return section(
    "tavoli",
    title,
    `${seats.tables.length ? "" : line("Nessuno è ancora seduto a un tavolo.", toTables)}<div id="ricerca" hidden><label for="cerca">Cerca una persona</label><input id="cerca" type="search" autocomplete="off" autocapitalize="off" enterkeyhint="search"><p id="quanti" class="muted" role="status"></p><ul id="trovati" class="found"></ul></div><div id="elenco">${groups}</div>`,
  );
}

export function renderDay(input: {
  data: DayData;
  now: Date;
  theme: Theme;
  fonts: DayFonts;
}): string {
  const { data, now, theme, fonts } = input;
  const made = stampText(now);
  const place = data.place ? [data.place.name, data.place.town].filter(Boolean).join(", ") : "";
  const css = [
    face(fonts.latin, "U+0000-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC"),
    face(fonts.latinExt, "U+0100-02BA,U+1E00-1E9F"),
    generateThemesCss([theme]),
    DAY_STYLE,
  ].join("\n");
  const sections = [programme(data, now), numbers(data), tables(data)].filter(Boolean);
  return `<!doctype html>
<html lang="it" data-theme="${e(theme.id)}" data-mode="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="${e(theme.light.background)}" data-light="${e(theme.light.background)}" data-dark="${e(theme.dark.background)}">
<title>${TITLE} · ${APP_NAME}</title>
<link rel="manifest" href="/manifest.webmanifest">
<style>${css}</style>
<script>${HEAD_SCRIPT}</script>
</head>
<body>
<main class="wrap">
<header>
<p class="kicker">${TITLE}</p>
<h1>${e(data.couple ?? "Il vostro matrimonio")}</h1>
${data.date ? `<p class="date">${longDay(data.date)}</p>` : ""}
${place ? `<p>${e(place)}</p>` : ""}
${data.address ? `<p class="muted">${e(data.address)}</p>` : ""}
${data.dateState === "provisional" ? `<p class="tag">Data provvisoria</p>` : ""}
</header>
<div class="tools">
<p class="age" id="eta" data-made="${now.getTime()}" data-time="${made.time}" data-day="${made.day}">Dati delle ${made.time}</p>
<p class="age stale" id="rete" role="status" hidden>Siete senza rete: restano i dati salvati.</p>
<div class="buttons">
<button type="button" class="btn" id="aggiorna" hidden>Aggiorna</button>
<button type="button" class="btn" id="modo" hidden>Scuro</button>
<button type="button" class="btn" id="sveglia" aria-pressed="false" hidden>Schermo acceso</button>
<a class="btn net-only" href="/">Torna all'app</a>
</div>
</div>
${nowCard(data, now)}
<div class="cols">
${sections.join("\n")}
</div>
</main>
<nav class="dock" aria-label="Parti della pagina">
${data.moments.status === "hidden" ? "" : `<a href="#programma">Programma</a>`}
${data.suppliers.status === "hidden" ? "" : `<a href="#numeri">Numeri</a>`}
${data.guests.status === "hidden" ? "" : `<a href="#tavoli">Tavoli</a>`}
</nav>
<script>${DAY_SCRIPT}</script>
</body>
</html>`;
}

/** The page for who may read none of it, and when nothing at all could be read. Same rule: no file asked for. */
export function renderDayMessage(title: string, text: string): string {
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex, nofollow"><title>${e(title)}</title><style>body{margin:0;padding:40px 24px;font:18px/1.5 system-ui,sans-serif}h1{font-size:28px;line-height:1.3}</style></head><body><h1>${e(title)}</h1><p>${e(text)}</p><p><a href="/">Torna all'app</a></p></body></html>`;
}
