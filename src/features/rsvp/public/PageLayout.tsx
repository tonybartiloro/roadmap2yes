import type { ReactNode } from "react";
import { JumpPills, type Jump } from "./JumpPills";
import styles from "./page-layout.module.css";

/** The parts the couple writes, already drawn on the server. Absent or null = no section, no gap, no link. */
export type PageSections = { place?: ReactNode; story?: ReactNode; dress?: ReactNode };

function Slot({ name, children }: { name: string; children: ReactNode }) {
  return children ? (
    <div className={styles.slot} data-slot={name}>
      {children}
    </div>
  ) : null;
}

/**
 * The guest page, the same for the open and the closed view (so the gift list keeps its place in the tree).
 * On a phone one column in the order of the plan; from 1024 px place, story and dress on the left. Where the
 * right column is short the dress moves there; for party guests only the photos also sit beside the gift list.
 */
export function PageLayout({
  banner,
  hero,
  jumps,
  answers,
  programme,
  photos,
  gifts,
  sections = {},
  allParty,
  footer,
}: {
  banner?: ReactNode;
  hero: ReactNode;
  /** null = no jump links yet: before anybody answers the form comes first. */
  jumps: { answers: string; programme: boolean; gifts: boolean; photos: boolean } | null;
  answers: ReactNode;
  programme: ReactNode;
  photos: ReactNode;
  gifts: ReactNode;
  sections?: PageSections | undefined;
  allParty: boolean;
  footer: ReactNode;
}) {
  const { place, story, dress } = sections;
  // Two columns only with something tall for the left one: the dress alone would leave it empty.
  const wide = Boolean(place || story);
  const party = allParty && wide;
  const layout = party ? "party" : wide ? "two" : "one";
  // Without a programme (nobody has said yes) or with the party's short one, the dress evens the columns.
  const dressRight = wide && (allParty || !programme);

  const links: (Jump | false)[] = jumps
    ? [
        { id: "risposte", label: jumps.answers, wideOnly: true },
        Boolean(place) && { id: "luogo", label: "Luogo" },
        jumps.programme && { id: "programma", label: "Programma" },
        Boolean(story) && { id: "storia", label: "Storia" },
        Boolean(dress) && { id: "vestiti", label: "Vestiti" },
        jumps.gifts && { id: "lista-nozze", label: "Regali" },
        jumps.photos && { id: "foto-video", label: "Foto" },
      ]
    : [];

  return (
    <div className={styles.page} data-layout={layout}>
      {banner ? <div className={`${styles.column} pt-4`}>{banner}</div> : null}
      {hero}
      <JumpPills items={links.filter((link): link is Jump => link !== false)} />
      <div className={styles.column}>
        <div className={styles.grid}>
          <div className={styles.main}>
            <Slot name="answers">{answers}</Slot>
            <Slot name="programme">{programme}</Slot>
            {dressRight ? <Slot name="dress">{dress}</Slot> : null}
            {party ? null : <Slot name="photos">{photos}</Slot>}
          </div>
          <div className={styles.side}>
            <Slot name="place">{place}</Slot>
            <Slot name="story">{story}</Slot>
            {dressRight ? null : <Slot name="dress">{dress}</Slot>}
          </div>
          <div className={styles.bottom}>
            <Slot name="gifts">{gifts}</Slot>
            {party ? <Slot name="photos">{photos}</Slot> : null}
          </div>
        </div>
      </div>
      <div className={styles.column}>{footer}</div>
    </div>
  );
}
