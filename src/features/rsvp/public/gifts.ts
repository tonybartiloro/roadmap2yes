/**
 * The guests' gift list (FEAT-2026-016), pure and client-safe (no server-only, no Node): types, the
 * key-by-key rebuild of the `gifts` block (ADR-0008 pt. 8), the order of BR5, the outcome table of
 * design.md section 1 (single source of codes and texts) and small view helpers.
 */

export const GIFT_LIMIT = 5;

export type PublicGiftState = "available" | "mine" | "taken" | "open" | "joined";

export type PublicGiftItem = {
  id: string;
  kind: "item" | "fund";
  name: string;
  /** Price of a Regalo; always null for a Quota (D1). */
  price_cents: number | null;
  state: PublicGiftState;
  /** Only an http(s) link survives; anything else is null. */
  url: string | null;
};

export type PublicGifts = { limit_reached: boolean; items: PublicGiftItem[] };

/** What `rsvp_gift_choose` can answer on a working link. */
export const RPC_OUTCOMES = [
  "reserved",
  "already_mine",
  "cancelled",
  "already_free",
  "taken",
  "limit",
  "joined",
  "already_joined",
  "left",
  "already_left",
  "gone",
  "list_off",
] as const;
export type RpcOutcome = (typeof RPC_OUTCOMES)[number];

export const GIFT_OPS = ["reserve", "cancel"] as const;
export type GiftOp = (typeof GIFT_OPS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isGiftUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const isGiftOp = (v: unknown): v is GiftOp =>
  typeof v === "string" && (GIFT_OPS as readonly string[]).includes(v);

export const isGiftKind = (v: unknown): v is "item" | "fund" => v === "item" || v === "fund";

// ---- pickGifts ------------------------------------------------------------------------------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const STATES: Record<PublicGiftItem["kind"], readonly PublicGiftState[]> = {
  item: ["available", "mine", "taken"],
  fund: ["open", "joined"],
};

function httpUrlOrNull(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

function pickItem(raw: unknown): PublicGiftItem | null {
  if (!isObj(raw)) return null;
  const { id, kind, name, state, price_cents: price } = raw;
  if (typeof id !== "string" || typeof name !== "string") return null;
  if (kind !== "item" && kind !== "fund") return null;
  if (typeof state !== "string" || !STATES[kind].includes(state as PublicGiftState)) return null;
  if (
    price !== null &&
    price !== undefined &&
    !(typeof price === "number" && Number.isSafeInteger(price) && price >= 0)
  ) {
    return null;
  }
  const url = raw["url"];
  if (url !== null && url !== undefined && typeof url !== "string") return null;
  return {
    id,
    kind,
    name,
    price_cents: kind === "item" && typeof price === "number" ? price : null,
    state: state as PublicGiftState,
    url: httpUrlOrNull(url),
  };
}

/**
 * Rebuilds the block key by key: an unknown key never reaches the browser. `null`/absent/no items
 * = no section (off, empty, old schema); `undefined` = malformed (the caller answers `retry`).
 */
export function pickGifts(raw: unknown): PublicGifts | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (!isObj(raw) || typeof raw["limit_reached"] !== "boolean" || !Array.isArray(raw["items"])) {
    return undefined;
  }
  const items = raw["items"].map(pickItem);
  if (!items.every((i): i is PublicGiftItem => i !== null)) return undefined;
  return items.length === 0 ? null : { limit_reached: raw["limit_reached"], items };
}

export function pickOutcome(raw: unknown): RpcOutcome | null {
  return (RPC_OUTCOMES as readonly unknown[]).includes(raw) ? (raw as RpcOutcome) : null;
}

// ---- order (BR5) ----------------------------------------------------------------------------

export type GiftLayout = { main: string[]; taken: string[] };

const isTaken = (i: PublicGiftItem) => i.state === "taken";

/**
 * Fixed at the first render: yours (Regalo "mine", Quota "joined"), then available and open Quote,
 * then the taken ones (inside "Già presi"). Server order is kept inside each group.
 */
export function layoutGifts(items: readonly PublicGiftItem[]): GiftLayout {
  const mine = items.filter((i) => i.state === "mine" || i.state === "joined");
  const rest = items.filter((i) => i.state === "available" || i.state === "open");
  return {
    main: [...mine, ...rest].map((i) => i.id),
    taken: items.filter(isTaken).map((i) => i.id),
  };
}

/**
 * Applies fresh states to a fixed layout: nobody moves after an action. An id the layout does not
 * know (new item) goes at the end of its group; one that is gone is dropped.
 */
export function arrangeGifts(
  layout: GiftLayout,
  items: readonly PublicGiftItem[],
): { main: PublicGiftItem[]; taken: PublicGiftItem[] } {
  const byId = new Map(items.map((i) => [i.id, i]));
  const place = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const known = new Set([...layout.main, ...layout.taken]);
  const fresh = items.filter((i) => !known.has(i.id));
  return {
    main: [...place(layout.main), ...fresh.filter((i) => !isTaken(i))],
    taken: [...place(layout.taken), ...fresh.filter(isTaken)],
  };
}

/** "Tutto già preso. Grazie!": nothing available and nothing yours. */
export function nothingToChoose(items: readonly PublicGiftItem[]): boolean {
  return !items.some((i) => !isTaken(i));
}

/** Regali the recipient holds (Quote do not count). */
export function chosenCount(gifts: PublicGifts | null): number {
  return gifts?.items.filter((i) => i.kind === "item" && i.state === "mine").length ?? 0;
}

// ---- outcomes (design.md section 1) ---------------------------------------------------------

export const ESITI = [
  "preso",
  "libero",
  "gia-tuo",
  "partecipi",
  "gia-partecipi",
  "non-partecipi",
  "preso-da-altri",
  "limite",
  "sparita",
  "spenta",
  "troppi",
  "riprova",
] as const;
export type Esito = (typeof ESITI)[number];

export const parseEsito = (v: unknown): Esito | null =>
  (ESITI as readonly unknown[]).includes(v) ? (v as Esito) : null;

export function esitoOfOutcome(outcome: RpcOutcome): Esito {
  switch (outcome) {
    case "reserved":
      return "preso";
    case "cancelled":
    case "already_free":
      return "libero";
    case "already_mine":
      return "gia-tuo";
    case "joined":
      return "partecipi";
    case "already_joined":
      return "gia-partecipi";
    case "left":
    case "already_left":
      return "non-partecipi";
    case "taken":
      return "preso-da-altri";
    case "limit":
      return "limite";
    case "gone":
      return "sparita";
    case "list_off":
      return "spenta";
  }
}

type EsitoInfo = {
  tone: "status" | "alert";
  text: string;
  anchor: "item" | "list";
  count: boolean;
};

const ESITO_INFO: Record<Esito, EsitoInfo> = {
  preso: { tone: "status", text: "Fatto: lo regali tu.", anchor: "item", count: true },
  libero: { tone: "status", text: "Fatto: è di nuovo disponibile.", anchor: "item", count: true },
  "gia-tuo": { tone: "status", text: "Lo regali già tu.", anchor: "item", count: true },
  partecipi: {
    tone: "status",
    text: "Fatto: partecipi. Lo segnalo agli sposi.",
    anchor: "item",
    count: false,
  },
  "gia-partecipi": { tone: "status", text: "Partecipi già.", anchor: "item", count: false },
  "non-partecipi": {
    tone: "status",
    text: "Fatto: non partecipi più.",
    anchor: "item",
    count: false,
  },
  "preso-da-altri": {
    tone: "alert",
    text: "Qualcun altro l'ha appena scelto: guarda gli altri regali.",
    anchor: "item",
    count: false,
  },
  limite: {
    tone: "alert",
    text: `Puoi prenotare al massimo ${GIFT_LIMIT} regali. Togline uno per sceglierne un altro.`,
    anchor: "item",
    count: false,
  },
  sparita: { tone: "alert", text: "Questa voce non c'è più.", anchor: "list", count: false },
  spenta: { tone: "alert", text: "La lista non è più visibile.", anchor: "list", count: false },
  troppi: {
    tone: "alert",
    text: "Troppi tentativi: riprova tra 15 minuti.",
    anchor: "list",
    count: false,
  },
  riprova: {
    tone: "alert",
    text: "Non sono riuscito a salvare: riprova tra un momento.",
    anchor: "item",
    count: false,
  },
};

export const esitoTone = (e: Esito): "status" | "alert" => ESITO_INFO[e].tone;

/** "Hai scelto 1 regalo su 5" / "... N regali su 5" / over the limit (BR7, P9) "... N regali (massimo 5)". */
export function countLine(n: number): string {
  if (n === 1) return `Hai scelto 1 regalo su ${GIFT_LIMIT}`;
  return n > GIFT_LIMIT
    ? `Hai scelto ${n} regali (massimo ${GIFT_LIMIT})`
    : `Hai scelto ${n} regali su ${GIFT_LIMIT}`;
}

/** The text of the status line; the count follows a Regalo choice outcome when N > 0. */
export function esitoText(esito: Esito, chosen: number): string {
  const info = ESITO_INFO[esito];
  return info.count && chosen > 0 ? `${info.text} ${countLine(chosen)}.` : info.text;
}

/** Where the 303 lands: the item, or the section for the outcomes without a usable item. */
export function esitoAnchor(esito: Esito, itemId: string | null): string {
  return ESITO_INFO[esito].anchor === "item" && itemId !== null && isGiftUuid(itemId)
    ? `#voce-${itemId}`
    : "#lista-nozze";
}

/** With JS (`js` = "1"): the answer as a state, no redirect. `gifts: undefined` = unchanged. */
export type GiftFormState =
  | { status: "idle" }
  | { status: "result"; esito: Esito; itemId: string | null; gifts?: PublicGifts | null }
  /** The link stopped working: the whole page is replaced by the neutral content (AC7). */
  | { status: "unavailable" };

export const GIFT_IDLE: GiftFormState = { status: "idle" };

// ---- view helpers---------------------------------------------------------------------------

const HOST_MAX = 30;

/** "Vedi su {host}": no `www`, cut at ~30 characters; IDN stays in its punycode form (no homographs). */
export function giftHost(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const host = u.hostname.replace(/^www\./, "");
    if (host === "") return null;
    return host.length > HOST_MAX ? `${host.slice(0, HOST_MAX - 1)}…` : host;
  } catch {
    return null;
  }
}

/** "circa € 120" only for a price above zero (P6); null otherwise. */
export function giftPrice(cents: number | null): string | null {
  if (cents === null || !Number.isFinite(cents) || cents <= 0) return null;
  return `circa € ${new Intl.NumberFormat("it-IT").format(Math.max(1, Math.round(cents / 100)))}`;
}
