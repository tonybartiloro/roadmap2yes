/**
 * Who stands in which column of the guest page from 1024 px (FEAT-2026-039). The two columns end on the same
 * line, so what one lacks would be empty space inside its cards: the arrangement is chosen from what is on the
 * page and the rough height of each card (measured at 1280 px). Pure, the same on the server and in the
 * browser: nothing is measured there and nothing moves after the load. The gift list is not here: it keeps
 * what the guest chose, so it never changes parent.
 */
export type PageShape = {
  /** `closed`: the summary alone, without "Modifica". */
  answers: { people: number; known: boolean; diets: number; closed?: boolean };
  place: { map: boolean; note: boolean } | null;
  /** Moments of the programme; 0 = no programme. */
  programme: number;
  story: { paragraphs: number[]; photo: boolean } | null;
  dress: { chars: number; colours: number; longNames?: boolean } | null;
  photos: boolean;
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

const GAP = 24;
/** Empty space nobody notices at the foot of a card. */
const FINE = 30;
/** How far a photo can be stretched and still look like a photo. */
const STRETCH = 420;

const lines = (chars: number, perLine: number) => Math.ceil(chars / perLine);

/** The height of a card, and how much more it can take gracefully. */
function size(card: Card, side: "left" | "right", beside: boolean, shape: PageShape) {
  const left = side === "left";
  const still = (height: number) => ({ height, stretch: 0 });
  switch (card) {
    case "answers": {
      const { people, known, diets, closed } = shape.answers;
      return still(
        known
          ? (closed ? 85 : 190) + 50 * people + 23 * diets
          : 180 + 121 * people + (people > 1 ? 100 : 0),
      );
    }
    case "place":
      return still(249 + (shape.place?.map ? 398 : 0) + (shape.place?.note ? 36 : 0));
    case "programme":
      return still(150 + 62 * shape.programme);
    case "photos":
      return still(220);
    case "dress": {
      const { chars, colours, longNames } = shape.dress!;
      const text = 26 * lines(chars, left ? 80 : 52);
      return still(92 + text + 58 * Math.ceil(colours / (left && !longNames ? 4 : 2)));
    }
    case "story": {
      const { paragraphs, photo } = shape.story!;
      const tall = (perLine: number) =>
        paragraphs.reduce((sum, p) => sum + 26 * lines(p, perLine) + 10, 70);
      const text = tall(left ? 70 : 50);
      if (!photo) return still(text);
      // next to the photo the words have less room
      return beside
        ? { height: Math.max(tall(42), 272), stretch: 90 }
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
  // the other side only for what is there; the story leaves the left only if the place stays
  const sides = (there: boolean, usual: "left" | "right", movable = there) =>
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
