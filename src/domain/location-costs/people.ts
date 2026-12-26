import type {
  CountTriple,
  EstimateCounts,
  EstimateSetting,
  EstimateSource,
  GuestBandValue,
  Headcount,
  People,
} from "./types";

export const MAX_MANUAL_PEOPLE = 9999;

export interface BandPrefill {
  readonly people: People;
  /** `over_120`: 120 is only the edge of the band, the couple should correct it. */
  readonly needsReview: boolean;
}

/** Upper edge of the band in adults (D1); `unknown` or missing gives nothing. */
export function bandPrefill(band: GuestBandValue | null | undefined): BandPrefill | null {
  const adults = band === "up_to_50" ? 50 : band === "50_80" ? 80 : band === "80_120" ? 120 : null;
  if (adults !== null) return { people: { adults, children: 0, infants: 0 }, needsReview: false };
  if (band === "over_120") {
    return { people: { adults: 120, children: 0, infants: 0 }, needsReview: true };
  }
  return null;
}

export interface ResolvedPeople {
  /** `null` = numbers not readable (no `guests/read`): "Numero non disponibile". */
  readonly people: Headcount | null;
  readonly source: EstimateSource;
  /** No explicit choice yet: the default of D2 applies and is marked "(predefinita)". */
  readonly isDefault: boolean;
  /** Who made the last choice ("Cambiato da {nome}"); `null` for the default. */
  readonly writerId: string | null;
  /** Default taken from `over_120`: "correggi". */
  readonly needsReview: boolean;
}

const NOBODY: People = { adults: 0, children: 0, infants: 0 };

const fromTriple = (t: CountTriple): People => ({
  adults: t.adult,
  children: t.child,
  infants: t.infant,
});

/**
 * The counts of a source: `all` is everyone alive, `party` the party-only subset (absent = 0).
 * `main` is the difference, never below 0 (a defensive clamp: party is a subset by construction).
 */
function split(all: CountTriple, party: CountTriple | undefined): Headcount {
  const a = fromTriple(all);
  const p = party ? fromTriple(party) : NOBODY;
  return {
    main: {
      adults: Math.max(0, a.adults - p.adults),
      children: Math.max(0, a.children - p.children),
      infants: Math.max(0, a.infants - p.infants),
    },
    party: p,
  };
}

const minus = (all: CountTriple, out: CountTriple | undefined): CountTriple => ({
  adult: Math.max(0, all.adult - (out?.adult ?? 0)),
  child: Math.max(0, all.child - (out?.child ?? 0)),
  infant: Math.max(0, all.infant - (out?.infant ?? 0)),
});

/** Who may still come: the guest list without who answered no. */
function expected(counts: EstimateCounts): Headcount {
  return split(
    minus(counts.guestList, counts.no),
    counts.guestListParty && minus(counts.guestListParty, counts.noParty),
  );
}

/** The numbers written by hand (6 of them); missing ones are 0. */
export function manualPeople(setting: EstimateSetting): Headcount {
  return {
    main: {
      adults: setting.manualAdults ?? 0,
      children: setting.manualChildren ?? 0,
      infants: setting.manualInfants ?? 0,
    },
    party: {
      adults: setting.manualPartyAdults ?? 0,
      children: setting.manualPartyChildren ?? 0,
      infants: setting.manualPartyInfants ?? 0,
    },
  };
}

/**
 * Numbers for the estimates (D1, D2, BR3, BR5).
 * - The guest list is counted without who answered no: they will not be there.
 * - With a saved setting: its source. Manual keeps its own numbers whatever the source (BR5).
 * - Without: the guest list if it has people besides the spouses (BR13), else the band prefill as manual numbers (empty band
 *   gives 0 people, the sheet then asks "Quante persone pensi di invitare?").
 * - `counts === null` (unreadable) and a list/yes source, or no setting: `people = null`.
 */
export function resolvePeople(
  setting: EstimateSetting | null,
  counts: EstimateCounts | null,
  band: GuestBandValue | null | undefined,
): ResolvedPeople {
  if (setting) {
    const people =
      setting.source === "manual"
        ? manualPeople(setting)
        : counts
          ? setting.source === "guest_list"
            ? expected(counts)
            : split(counts.yes, counts.yesParty)
          : null;
    return {
      people,
      source: setting.source,
      isDefault: false,
      writerId: setting.updatedBy,
      needsReview: false,
    };
  }
  if (counts === null) {
    return {
      people: null,
      source: "guest_list",
      isDefault: true,
      writerId: null,
      needsReview: false,
    };
  }
  const list = counts.guestList;
  // BR13: the spouses are inside the list and count in the estimate, but a list of only them is
  // "empty": the band prefill applies as before. Absent `spouses` (old schema) is 0.
  if (list.adult + list.child + list.infant - (counts.spouses ?? 0) > 0) {
    return {
      people: expected(counts),
      source: "guest_list",
      isDefault: true,
      writerId: null,
      needsReview: false,
    };
  }
  const prefill = bandPrefill(band);
  return {
    people: { main: prefill?.people ?? NOBODY, party: NOBODY },
    source: "manual",
    isDefault: true,
    writerId: null,
    needsReview: prefill?.needsReview ?? false,
  };
}

export const headCount = (p: People): number => p.adults + p.children + p.infants;

/** Everyone counted: main + party. */
export const totalHeadCount = (h: Headcount): number => headCount(h.main) + headCount(h.party);
