/**
 * The shared cases of the programme (invented data): the domain test and the test against the database read
 * the SAME list. `written` is in the order of writing.
 */
import type { Audience } from ".";

export const WRITTEN: { starts: string; title: string; audience: Audience }[] = [
  { starts: "20:00", title: "Cena", audience: "wedding" },
  { starts: "01:30", title: "Spaghettata", audience: "all" },
  { starts: "16:30", title: "Cerimonia", audience: "wedding" },
  { starts: "05:59", title: "Saluti dell'alba", audience: "party" },
  { starts: "06:00", title: "Colazione", audience: "all" },
  { starts: "22:00", title: "Ingresso dal giardino", audience: "party" },
  { starts: "22:30", title: "Taglio della torta", audience: "all" },
  { starts: "22:00", title: "Primo ballo", audience: "all" },
];

export const EXPECTED = {
  /** Everything written, as the couple sees it. */
  ordered: [
    "Colazione",
    "Cerimonia",
    "Cena",
    "Ingresso dal giardino",
    "Primo ballo",
    "Taglio della torta",
    "Spaghettata",
    "Saluti dell'alba",
  ],
  everything: [
    "Colazione",
    "Cerimonia",
    "Cena",
    "Primo ballo",
    "Taglio della torta",
    "Spaghettata",
  ],
  party: [
    "Colazione",
    "Ingresso dal giardino",
    "Primo ballo",
    "Taglio della torta",
    "Spaghettata",
    "Saluti dell'alba",
  ],
};
