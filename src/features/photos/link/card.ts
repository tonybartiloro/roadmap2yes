import { fromDay, stateText } from "@/domain/photos";
import type { PageState } from "../contract";

/** "Foto e video" in the personal page (FEAT-2026-035, AC12). Plain data: it travels to the browser. */
export type PhotosCard = {
  text: string;
  /** Null = nothing to open yet (or any more). */
  button: { label: string; href: string } | null;
  /** Files can be sent now: also "Vai a foto e video" at the top of the page. */
  open: boolean;
};

/** The words of design.md, "Link personale". Null = no card. */
export function photosCard(
  token: string,
  read: { state: PageState; opensOn: string | null; gallery: boolean },
): PhotosCard | null {
  const to = (label: string) => ({ label, href: `/foto/${token}` });
  const look = read.gallery ? to("Guarda le foto") : null;
  switch (read.state) {
    case "open":
      return read.gallery
        ? {
            text: "Carica e guarda le foto della giornata.",
            button: to("Apri foto e video"),
            open: true,
          }
        : { text: "Mandaci le foto della giornata.", button: to("Carica le foto"), open: true };
    case "not_open":
      return {
        text: read.opensOn
          ? `Potrai caricare ${fromDay(read.opensOn)}.`
          : stateText("not_open", { opensOn: null, couple: "" }).text,
        button: null,
        open: false,
      };
    case "closed":
      // With nothing to look at there is nothing to say.
      return look ? { text: "La raccolta è chiusa.", button: look, open: false } : null;
    default:
      return { text: "Per ora non si può caricare.", button: look, open: false };
  }
}
