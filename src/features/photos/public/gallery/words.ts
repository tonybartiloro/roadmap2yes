/**
 * The words of the gallery that are not in `gallery.ts`: the labels, and the masculine of "il video"
 * wherever a text of the design speaks of "la foto" (they always agree).
 */
import { GALLERY_TEXT, dayOf } from "@/domain/photos/gallery";
import type { GalleryFile, MediaKind } from "../../contract";

const weekday = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", weekday: "long" });
const clock = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
});

/** "Foto di Marta, sabato 21:42", with the state of one's own file. */
export function fileLabel(file: GalleryFile): string {
  const video = file.kind === "video";
  const what = file.mine
    ? video
      ? "Il tuo video"
      : "La tua foto"
    : `${video ? "Video" : "Foto"} di ${file.name}`;
  const day = weekday.format(new Date(`${dayOf(file.at)}T00:00:00Z`));
  const state = statePill(file);
  return `${what}, ${day} ${clock.format(new Date(file.at))}${state ? `, ${state.toLowerCase()}` : ""}`;
}

/** "In attesa" or "Solo tu": only on one's own files. */
export function statePill(file: GalleryFile): string | null {
  if (file.seen === "review") return GALLERY_TEXT.reviewPill;
  if (file.seen === "you") return GALLERY_TEXT.youPill;
  return null;
}

export function stateLine(file: GalleryFile): string | null {
  const video = file.kind === "video";
  if (file.seen === "review") {
    return video ? "Gli altri lo vedranno dopo il sì degli sposi." : GALLERY_TEXT.review;
  }
  if (file.seen === "you") return video ? "Gli altri non lo vedono." : GALLERY_TEXT.you;
  return null;
}

export function reportWords(kind: MediaKind) {
  const video = kind === "video";
  return {
    ask: video ? "Chiedi di toglierlo" : "Chiedi di toglierla",
    title: video ? "Chiedere di toglierlo?" : GALLERY_TEXT.reportTitle,
    text: video
      ? "Lo nascondiamo subito e avvisiamo gli sposi. Non serve dire chi sei né perché."
      : GALLERY_TEXT.report,
    confirm: video ? "Sì, chiedi di toglierlo" : "Sì, chiedi di toglierla",
    hidden: video ? "Fatto: non lo vede più nessuno." : GALLERY_TEXT.reported,
    couple: GALLERY_TEXT.reportedToCouple,
  };
}

export function deleteWords(kind: MediaKind) {
  const video = kind === "video";
  return {
    title: video ? "Eliminare questo video?" : "Eliminare questa foto?",
    confirm: video ? "Sì, elimina il video" : "Sì, elimina la foto",
    done: video ? "Eliminato." : "Eliminata.",
  };
}

export const FAILED = "Non ci riesco adesso: riprova tra poco.";
