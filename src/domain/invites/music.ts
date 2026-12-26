/**
 * The music of the opening: chosen by the couple for the wedding, the party and the save the date, "Nessuna musica"
 * until then. Ids are saved in the database (`20270104100000_invite_music.sql`) and name the files in
 * `public/musica`: one that was published is never taken away.
 */
export const MUSIC = [
  { id: "mendelssohn", name: "Marcia nuziale", detail: "Mendelssohn" },
  { id: "wagner", name: "Marcia nuziale", detail: "Wagner" },
  { id: "canone", name: "Canone", detail: "Pachelbel" },
  { id: "promessa", name: "La promessa", detail: "piano e violino" },
  { id: "primo-ballo", name: "Primo ballo", detail: "valzer lento" },
  { id: "viva-gli-sposi", name: "Viva gli sposi", detail: "da festa" },
] as const;

export type MusicId = (typeof MUSIC)[number]["id"];

export const NO_MUSIC = "Nessuna musica";

export const isMusicId = (value: unknown): value is MusicId => MUSIC.some((m) => m.id === value);

/** "Marcia nuziale di Wagner" is said in one breath: name and detail together, as in the list. */
export function musicName(id: MusicId | null): string {
  const found = MUSIC.find((m) => m.id === id);
  return found ? `${found.name}, ${found.detail}` : NO_MUSIC;
}

export const musicUrl = (id: MusicId): string => `/musica/${id}.m4a`;
