/**
 * Who stands in which column of the guest page from 1024 px (FEAT-2026-039). The two columns end on the same
 * line, so what one lacks would be empty space inside its cards: the arrangement is chosen from what is on the
 * page and the rough height of each card (measured at 1280 px). Pure, the same on the server and in the
 * browser: nothing is measured there and nothing moves after the load. The gift list is not here: it keeps
 * what the guest chose, so it never changes parent.
 */
import { namesFor, type PublicProgramme } from "./programme";
import type { Person } from "./state";

export type PageShape = {
  /** `closed`: the summary alone, without "Modifica". `inviteLines`: see `inviteLines()`, on the form only. */
  answers: {
    people: number;
    known: boolean;
    diets: number;
    closed?: boolean;
    inviteLines?: number;
  };
  /** `note`: characters of the couple's note, 0 = none. */
  place: { map: boolean; note: number } | null;
  /** Moments of the programme; 0 = no programme. */
  programme: number;
  /** See `programmeLines()`. */
  programmeLines?: number;
  story: { paragraphs: number[]; photo: boolean } | null;
  dress: { chars: number; colours: number; longNames?: boolean } | null;
  photos: boolean;
  /** The photo card says one line; with a button under it, it is taller. */
  photosButton?: boolean;
};

export type Card = "place" | "programme" | "story" | "dress" | "photos" | "answers";
export type Arrangement = {
  left: Card[];
  right: Card[];
  /** The photo of the story next to the words, or under them. */
  story: "beside" | "under";
};

/** The rows of food needs under the names, each a line more in the summary. */
export const dietRows = (
  people: readonly { status: string | null; diet: readonly string[]; diet_note: string | null }[],
) => people.filter((p) => p.status === "yes" && (p.diet.length > 0 || p.diet_note)).length;

/** The lines under the names on the cards of the form: who is invited to what. */
export function inviteLines(people: readonly Person[], partyLine: string | null): number {
  const party = people.filter((p) => p.party_only === true).length;
  if (party === 0) return 0;
  // all for the party: the page says when and where at the top, if it knows
  if (party === people.length) return party * (partyLine ? 1 : 2);
  return people.length - party + 3 * party;
}

/** The small lines of the programme under the titles: places, notes, who a moment is for. */
export function programmeLines(
  programme: PublicProgramme | null | undefined,
  people: readonly Person[],
): number {
  return (programme?.moments ?? []).reduce(
    (sum, m) =>
      sum +
      (m.place ? lines(m.place.length, 46) : 0) +
      (m.note ?? "").split("\n").reduce((n, row) => n + lines(row.length, 46), 0) +
      (namesFor(m, people) ? 1 : 0),
    0,
  );
}

const GAP = 24;
/** Empty space nobody notices at the foot of a card. */
const FINE = 30;
/** How far a photo can be stretched and still look like a photo. */
const STRETCH = 420;

function lines(chars: number, perLine: number) {
  return Math.ceil(chars / perLine);
}

/** The height of a card, and how much more it can take gracefully. */
function size(card: Card, side: "left" | "right", beside: boolean, shape: PageShape) {
  const left = side === "left";
  const still = (height: number) => ({ height, stretch: 0 });
  switch (card) {
    case "answers": {
      const { people, known, diets, closed, inviteLines = 0 } = shape.answers;
      return still(
        known
          ? (closed ? 104 : 164) + 50 * people + 23 * diets
          : 156 + 121 * people + (people > 1 ? 118 : 0) + 22 * inviteLines,
      );
    }
    case "place": {
      const { map, note } = shape.place!;
      return still(249 + (map ? 398 : 0) + (note ? 14 + 22 * lines(note, 88) : 0));
    }
    case "programme":
      return still(118 + 46 * shape.programme + 21 * (shape.programmeLines ?? 0));
    case "photos":
      return still(130 + (shape.photosButton ? 62 : 0));
    case "dress": {
      const { chars, colours, longNames } = shape.dress!;
      const text = 26 * lines(chars, left ? 80 : 55);
      return still(110 + text + 58 * Math.ceil(colours / (left && !longNames ? 4 : 2)));
    }
    case "story": {
      const { paragraphs, photo } = shape.story!;
      const tall = (perLine: number) =>
        paragraphs.reduce((sum, p) => sum + 26 * lines(p, perLine) + 10, 96);
      const text = tall(left ? 88 : 58);
      if (!photo) return still(text);
      // next to the photo the words have less room
      return beside
        ? { height: Math.max(tall(57), 268), stretch: 90 }
        : { height: text + 16 + 176, stretch: STRETCH };
    }
  }
}

/** The empty space left in the worst card, and how much the photo is stretched. */
function judge({ left, right, story }: Arrangement, shape: PageShape) {
  const column = (cards: Card[], side: "left" | "right") => {
    const sizes = cards.map((card) => size(card, side, story === "beside", shape));
    return {
      height: sizes.reduce((sum, s) => sum + s.height, GAP * Math.max(0, sizes.length - 1)),
      stretch: Math.max(0, ...sizes.map((s) => s.stretch)),
      count: sizes.length,
    };
  };
  const [a, b] = [column(left, "left"), column(right, "right")];
  const short = a.height < b.height ? a : b;
  const gap = Math.abs(a.height - b.height);
  if (short.stretch > 0)
    return { empty: Math.max(0, gap - short.stretch), stretched: Math.min(gap, short.stretch) };
  return { empty: gap / Math.max(1, short.count), stretched: 0 };
}

export function arrange(shape: PageShape): Arrangement {
  const has = {
    programme: shape.programme > 0,
    story: shape.story !== null,
    dress: shape.dress !== null,
    photos: shape.photos,
  };
  // the other side only for what is there and with two columns (one column keeps the order of the code);
  // the story leaves the left only if the place stays
  const two = shape.place !== null || has.story;
  const sides = (there: boolean, usual: "left" | "right", movable = there && two) =>
    movable ? [usual, usual === "left" ? ("right" as const) : ("left" as const)] : [usual];
  const beside = shape.story?.photo ? [true, false] : [false];

  let best: { arrangement: Arrangement; score: number } | null = null;
  for (const programme of sides(has.programme, "right"))
    for (const story of sides(has.story, "left", has.story && shape.place !== null))
      for (const dress of sides(has.dress, "left"))
        for (const photos of sides(has.photos, "right"))
          for (const photo of beside) {
            const at = { programme, story, dress, photos };
            const order = ["programme", "story", "dress", "photos"] as const;
            const on = (side: "left" | "right") =>
              order.filter((card) => has[card] && at[card] === side);
            const arrangement: Arrangement = {
              left: [...(shape.place ? (["place"] as const) : []), ...on("left")],
              right: ["answers", ...on("right")],
              story: photo && story === "left" ? "beside" : "under",
            };
            const { empty, stretched } = judge(arrangement, shape);
            // even columns first; then the usual places, then the least stretched photo
            const moved =
              (programme === "left" && has.programme ? 8 : 0) +
              (story === "right" ? 4 : 0) +
              (photos === "left" && has.photos ? 3 : 0) +
              (dress === "right" && has.dress ? 1 : 0);
            const score = 1000 * Math.max(0, empty - FINE) + 100 * moved + stretched;
            if (!best || score < best.score) best = { arrangement, score };
          }
  return best!.arrangement;
}
