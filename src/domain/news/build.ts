import { displayName } from "@/lib/display-name";
import { formatEuro } from "@/lib/money";
import { isPlainDate, parsePlainDate } from "@/lib/dates/plain-date";
import type {
  AccountEventEntry,
  AuditEntry,
  DecisionEventEntry,
  NewsInput,
  NewsItem,
  NewsPerson,
  PhotoEventEntry,
} from "./types";

const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

/** "12 mar 2027". */
export function formatShortDate(date: string): string {
  if (!isPlainDate(date)) return date;
  const { year, month, day } = parsePlainDate(date);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

const DECISION_PHRASES: Record<string, { object: string; added: string }> = {
  date: { object: "la data", added: "un'opzione per la data" },
  location: { object: "la location", added: "una location" },
};

function decisionObject(key: string): string {
  return DECISION_PHRASES[key]?.object ?? "una scelta";
}

function decisionEventText(e: DecisionEventEntry, who: string): string | null {
  if (e.actorId === null) {
    // System events are never attributed to a person.
    return e.kind === "reference_auto"
      ? `Il riferimento è tornato automatico${e.referenceDate ? `: ora le scadenze seguono il ${formatShortDate(e.referenceDate)}` : ""}`
      : null;
  }
  switch (e.kind) {
    case "chosen":
      return DECISION_PHRASES[e.decisionKey]
        ? `${who} ha scelto ${decisionObject(e.decisionKey)}`
        : `${who} ha fatto una scelta`;
    case "reopened":
      return `${who} ha riaperto la scelta: ${decisionObject(e.decisionKey)}`;
    case "option_added":
      return e.optionTitle
        ? `${who} ha aggiunto un'opzione: ${e.optionTitle}`
        : `${who} ha aggiunto ${DECISION_PHRASES[e.decisionKey]?.added ?? "un'opzione"}`;
    case "reference_set":
      return e.referenceDate
        ? `${who} ha impostato il ${formatShortDate(e.referenceDate)} come riferimento per le scadenze`
        : `${who} ha impostato un riferimento per le scadenze`;
    case "reference_auto":
      return `${who} è tornato al riferimento automatico`;
    default:
      return null; // option_updated / option_removed / note: too noisy for the Home.
  }
}

function accountEventText(
  e: AccountEventEntry,
  who: string,
  viewerId: string,
  nameOf: (id: string | null) => string,
): string | null {
  switch (e.kind) {
    case "temp_code_set":
      return e.targetUserId === viewerId
        ? `${who} ha impostato un codice temporaneo per te`
        : `${who} ha impostato un codice temporaneo per ${nameOf(e.targetUserId)}`;
    case "code_changed":
      return `${who} ha cambiato il proprio codice d'accesso`;
    case "email_changed":
      return `${who} ha cambiato la propria email di accesso`;
    case "partner_account_created":
      return e.targetUserId === viewerId
        ? `${who} ha creato il tuo accesso`
        : `${who} ha creato l'accesso per ${nameOf(e.targetUserId)}`;
    case "invite_revoked":
      return `${who} ha annullato l'invito`;
    case "email_service_secret":
      return `${who} ha cambiato la password del servizio email.`;
    case "email_service_address":
      return `${who} ha cambiato l'indirizzo del servizio email.`;
    case "email_service_on":
      return `${who} ha acceso le email dell'app.`;
    case "email_service_off":
      return `${who} ha spento le email dell'app.`;
    case "email_service_removed":
      return `${who} ha tolto i dati del servizio email.`;
    default:
      return null; // a kind this code does not know (rollback after the migration): ignored
  }
}

const EMAIL_SERVICE_PAGE = "/altro/servizio-email";
const PHOTOS_PAGE = "/invitati/foto";
const PHOTOS_SETTINGS_PAGE = "/altro/foto-ospiti";

const SPACE_NAMES = { drive: "Google Drive", b2: "Backblaze", r2: "Cloudflare" } as const;

function photoEventText(e: PhotoEventEntry, who: string): { text: string; href: string } | null {
  const space = e.serviceKind ? SPACE_NAMES[e.serviceKind] : "uno spazio";
  const files = e.n === 1 ? "1 file" : `${e.n} file`;
  const settings = (text: string) => ({ text, href: PHOTOS_SETTINGS_PAGE });
  const photos = (text: string) => ({ text, href: PHOTOS_PAGE });
  switch (e.kind) {
    case "switched_on":
      return photos(`${who} ha acceso la raccolta delle foto degli ospiti.`);
    case "switched_off":
      return photos(`${who} ha spento la raccolta delle foto degli ospiti.`);
    case "stopped":
      return photos(`${who} ha fermato i caricamenti delle foto.`);
    case "reopened":
      return photos(`${who} ha riaperto i caricamenti delle foto.`);
    case "limits_changed":
      return settings(`${who} ha cambiato i limiti delle foto degli ospiti.`);
    case "qr_changed":
      return photos(`${who} ha cambiato il codice QR delle foto: quello vecchio non vale più.`);
    case "trial_started":
      return photos(`${who} ha avviato una prova delle foto degli ospiti.`);
    case "service_connected":
      return settings(`${who} ha collegato ${space} per le foto.`);
    case "service_paused":
      return settings(`${who} ha messo in pausa ${space}.`);
    case "service_disconnected":
      return settings(`${who} ha scollegato ${space}.`);
    case "photos_deleted":
      return e.n > 0 ? photos(`${who} ha eliminato ${files} degli ospiti.`) : null;
    case "all_deleted":
      return photos(`${who} ha eliminato tutte le foto degli ospiti (${files}).`);
    case "trial_deleted":
      return photos(`${who} ha eliminato le foto di prova.`);
    case "uploader_renamed":
      return photos(`${who} ha corretto il nome di chi ha mandato delle foto.`);
    case "uploader_blocked":
      return photos(`${who} ha bloccato i caricamenti di un ospite.`);
    case "uploader_unblocked":
      return photos(`${who} ha sbloccato i caricamenti di un ospite.`);
    case "gallery_on":
      return settings(`${who} ha fatto vedere agli ospiti le foto di tutti.`);
    case "gallery_off":
      return settings(`${who} ha spento le foto di tutti per gli ospiti.`);
    case "files_hidden":
      return e.n > 0 ? photos(`${who} ha nascosto ${files} agli ospiti.`) : null;
    case "files_shown":
      return e.n > 0 ? photos(`${who} ha lasciato vedere ${files} agli ospiti.`) : null;
    default:
      return null; // qr_created goes with "switched on"; unknown kinds are ignored
  }
}

const str = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** Whitelist of audit changes that matter to the other partner; anything else is `null`. */
function auditText(e: AuditEntry, who: string): string | null {
  const next = e.newData ?? {};
  const prev = e.oldData ?? {};
  switch (e.tableName) {
    case "tasks": {
      const title = str(next.title);
      if (!title) return null;
      if (e.op === "INSERT" && next.source === "user")
        return `${who} ha aggiunto il compito «${title}»`;
      if (e.op === "UPDATE" && prev.status === "todo" && next.status === "done") {
        return `${who} ha completato «${title}»`;
      }
      return null;
    }
    case "budget_versions": {
      const cents = next.total_cents;
      return e.op === "INSERT" && typeof cents === "number" && Number.isSafeInteger(cents)
        ? `${who} ha impostato il budget a ${formatEuro(cents)}`
        : null;
    }
    case "payments":
      return e.op === "UPDATE" && prev.paid !== true && next.paid === true
        ? `${who} ha segnato un pagamento come pagato`
        : null;
    default:
      return null;
  }
}

/**
 * "Novità dall'ultimo accesso" (AC41, plan §9): the other partner's relevant changes after
 * `since`, newest first. Audit rows are filtered through a whitelist; decision and account
 * events are mapped to Italian sentences. The viewer's own actions are left out.
 */
export function buildNews(input: NewsInput): NewsItem[] {
  const { viewerId, since, people } = input;
  if (since === null) return [];
  const byId = new Map<string, NewsPerson>(people.map((p) => [p.userId, p]));
  const nameOf = (id: string | null): string => displayName(id ? byId.get(id) : null);
  const isNew = (at: string, actorId: string | null) =>
    new Date(at).getTime() > new Date(since).getTime() && actorId !== viewerId;

  const items: NewsItem[] = [];
  for (const e of input.audit ?? []) {
    if (e.actorId === null || !isNew(e.at, e.actorId)) continue;
    const text = auditText(e, nameOf(e.actorId));
    if (text)
      items.push({ id: `audit:${e.id}`, at: e.at, actorId: e.actorId, source: "audit", text });
  }
  for (const e of input.accountEvents ?? []) {
    if (!isNew(e.at, e.actorId)) continue;
    const text = accountEventText(e, nameOf(e.actorId), viewerId, nameOf);
    if (text === null) continue;
    items.push({
      id: `account:${e.id}`,
      at: e.at,
      actorId: e.actorId,
      source: "account",
      text,
      ...(e.kind.startsWith("email_service_") ? { href: EMAIL_SERVICE_PAGE } : {}),
    });
  }
  for (const e of input.decisionEvents ?? []) {
    if (!isNew(e.at, e.actorId)) continue;
    const text = decisionEventText(e, nameOf(e.actorId));
    if (text) {
      items.push({
        id: `decision:${e.id}`,
        at: e.at,
        actorId: e.actorId,
        source: "decision",
        text,
      });
    }
  }
  for (const e of input.photoEvents ?? []) {
    if (e.actorId === null || !isNew(e.at, e.actorId)) continue;
    const entry = photoEventText(e, nameOf(e.actorId));
    if (entry) {
      items.push({
        id: `photos:${e.id}`,
        at: e.at,
        actorId: e.actorId,
        source: "photos",
        ...entry,
      });
    }
  }
  items.sort(
    (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime() || (a.id < b.id ? -1 : 1),
  );
  return input.limit === undefined ? items : items.slice(0, input.limit);
}
