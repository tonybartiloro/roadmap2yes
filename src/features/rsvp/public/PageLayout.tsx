import type { ReactNode } from "react";
import { arrange, type Card, type PageShape } from "./columns";
import { JumpPills, type Jump } from "./JumpPills";
import styles from "./page-layout.module.css";

/** The parts the couple writes, already drawn on the server. Absent or null = no section, no gap, no link. */
export type PageSections = {
  place?: ReactNode;
  story?: ReactNode;
  dress?: ReactNode;
  /** How big the drawn parts are, to share them between the columns. */
  shape?: Pick<PageShape, "place" | "story" | "dress">;
};

function Slot({ name, story, children }: { name: string; story?: string; children: ReactNode }) {
  return children ? (
    <div className={styles.slot} data-slot={name} data-story={story}>
      {children}
    </div>
  ) : null;
}

/**
 * The guest page, the same for the open and the closed view (so the gift list keeps its place in the tree).
 * On a phone one column in the order of the plan; from 1024 px two, shared by `arrange`, the gift list below.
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
  shape,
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
  /** What the page knows of the answers, the programme and the photos. */
  shape: Pick<PageShape, "answers" | "programme" | "programmeLines" | "photos" | "photosButton">;
  footer: ReactNode;
}) {
  const { place, story, dress } = sections;
  // Two columns only with something tall for the left one: the dress alone would leave it empty.
  const layout = place || story ? "two" : "one";
  const columns = arrange({
    place: null,
    story: null,
    dress: null,
    ...sections.shape,
    ...shape,
  });
  const nodes: Record<Card, ReactNode> = { answers, programme, photos, place, story, dress };
  const slots = (cards: readonly Card[]) =>
    cards.map((card) => (
      <Slot key={card} name={card} {...(card === "story" ? { story: columns.story } : {})}>
        {nodes[card]}
      </Slot>
    ));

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
          {/* the answers first in the code, though they stand on the right */}
          <div className={styles.main}>{slots(columns.right)}</div>
          <div className={styles.side}>{slots(columns.left)}</div>
          <div className={styles.bottom}>
            <Slot name="gifts">{gifts}</Slot>
          </div>
        </div>
      </div>
      <div className={styles.column}>{footer}</div>
    </div>
  );
}
