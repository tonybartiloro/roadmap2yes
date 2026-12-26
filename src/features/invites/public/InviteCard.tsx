import type { CSSProperties, ReactNode, Ref } from "react";
import { coupleMark, layoutNames, type InviteContent } from "@/domain/invites";
import { inviteFontClassName } from "../fonts";
import { resolveFont } from "../scene/text";
import {
  Bubbles,
  DecoCorners,
  Flap,
  Garden,
  Garland,
  GoldLeaf,
  LightStrings,
  Petals,
  Rose,
  Seal,
  Toast,
  WeddingRings,
} from "./art";
import { ON_TABLE, toneCssVariables } from "./tones";
import styles from "./invite.module.css";

/**
 * The invitation in HTML and CSS (design section 4): `InviteCard` is the still card, already open; `InviteClosed`
 * is the first thing a guest sees. Both fill the box they are in and measure themselves on its width (max 460 px),
 * so the same component serves the page and a small preview. No hooks but `useId`: the server renders them.
 */

/** Average width of a letter over the size, for Cormorant Garamond italic with some margin. */
const LETTER = 0.46;
const estimate = (text: string, size: number) => text.length * size * LETTER;

/** Size of the names in hundredths of the card width: the rule of design 2.5 without a canvas, equal on the server. */
export function namesSize(names: readonly string[]): number {
  return Math.round(layoutNames(names, 100, 140, estimate).size * 100) / 100;
}

/** Couple's names: as large as the longer one allows. */
export function coupleSize(couple: readonly string[]): number {
  const longest = Math.max(1, ...couple.map((name) => [...name].length));
  return Math.round(Math.max(8, Math.min(16.5, 78 / (longest * 0.5))) * 100) / 100;
}

/** Every name goes to a new line whole; "e" stays with the last one. */
function Names({ content, hidden }: { content: InviteContent; hidden?: boolean }) {
  const { names } = content;
  const last = names.length - 1;
  return (
    <p className={styles.names} aria-hidden={hidden || undefined} data-part="names">
      {names.map((name, i) => (
        <span key={i}>
          <span className={styles.whole}>
            {i > 0 && i === last ? `e ${name}` : i < last - 1 ? `${name},` : name}
          </span>
          {i === last ? null : " "}
        </span>
      ))}
    </p>
  );
}

type FrameProps = Readonly<{ content: InviteContent; className?: string | undefined; fit?: boolean | undefined; children: ReactNode }>;

function Frame({ content, className, fit, children }: FrameProps) {
  const couple = content.couple.join("");
  const vars = {
    ...toneCssVariables(content.style, content.colors),
    "--names": namesSize(content.names),
    "--couple": coupleSize(content.couple),
    "--couple-font":
      content.event === "party" && resolveFont("deco", couple) === "deco" ? "var(--font-invite-italiana)" : "var(--font-invite-garamond)",
  } as CSSProperties;
  return (
    <div className={`${inviteFontClassName} ${styles.frame} ${className ?? ""}`} style={vars} data-style={content.style} data-fit={fit || undefined}>
      <div className={styles.column}>{children}</div>
    </div>
  );
}

export type InviteCardProps = Readonly<{
  content: InviteContent;
  className?: string;
  /** Id of the title (the phrase), for `aria-labelledby`. */
  titleId?: string;
  titleRef?: Ref<HTMLHeadingElement>;
  /** The text of the invitation: it can take the focus. */
  textRef?: Ref<HTMLDivElement>;
  /** In a box of 4:5: a little smaller, so that date and place are in the picture too. */
  fit?: boolean;
}>;

export function InviteCard({ content, className, titleId, titleRef, textRef, fit }: InviteCardProps) {
  const [a, b] = content.couple;
  const { style } = content;
  const text = (
    <div ref={textRef} tabIndex={-1} className={styles.text} data-part="text">
      {/* same order as the approved animation: names, phrase, couple */}
      <Names content={content} />
      <h2 id={titleId} ref={titleRef} tabIndex={-1} className={styles.phrase}>
        {content.phrase}
      </h2>
      <p className={styles.couple}>
        <span className={styles.partner}>{a}</span>
        {b ? (
          <>
            {" "}
            <span className={styles.amp}>
              <span aria-hidden="true">&amp;</span>
              <span className="sr-only">e</span>
            </span>{" "}
            <span className={styles.partner}>{b}</span>
          </>
        ) : null}
      </p>
      <div className={styles.when}>
        <span className={styles.rule} aria-hidden="true" />
        <p className={styles.day}>{content.dayText}</p>
        {content.timeText ? <p className={styles.day}>{content.timeText}</p> : null}
        {/* empty only on a save the date without a town: an invitation always has "Luogo da confermare" */}
        {content.placeText ? <p className={styles.place}>{content.placeText}</p> : null}
      </div>
    </div>
  );
  const mark = coupleMark(content.couple);
  return (
    <Frame content={content} className={className} fit={fit}>
      {style === "ceralacca" || style === "nero-oro" ? (
        <>
          {style === "ceralacca" ? <Petals /> : <GoldLeaf />}
          <div className={styles.paper}>
            {style === "nero-oro" ? <DecoCorners /> : null}
            <Seal mark={mark} metal={style === "nero-oro"} />
            {text}
          </div>
          {style === "ceralacca" ? <Petals low /> : <GoldLeaf low />}
        </>
      ) : null}
      {style === "fioritura" ? (
        <>
          <Garland />
          {text}
          <Garland low />
        </>
      ) : null}
      {style === "fedi" ? (
        <>
          <WeddingRings linked />
          {text}
        </>
      ) : null}
      {style === "champagne" ? (
        <>
          <Bubbles />
          <Toast clink />
          {text}
        </>
      ) : null}
      {style === "luci" ? (
        <>
          <LightStrings lit={1} />
          {text}
          <Garden />
        </>
      ) : null}
    </Frame>
  );
}

/** Closed: envelope (or the first picture of the style) and the names. `silent` = already read elsewhere. */
export function InviteClosed({ content, className, silent }: { content: InviteContent; className?: string; silent?: boolean }) {
  const { style } = content;
  return (
    <Frame content={content} className={className}>
      <div className={styles.closed}>
        {ON_TABLE.includes(style) ? (
          <div className={styles.envelope}>
            <Flap />
            <Seal mark={coupleMark(content.couple)} metal={style === "nero-oro"} />
            <Names content={content} hidden={silent === true} />
          </div>
        ) : (
          <>
            {style === "luci" ? <LightStrings lit={3} /> : null}
            {style === "champagne" ? <Bubbles /> : null}
            <div className={styles.first}>
              {style === "fioritura" ? <Rose /> : null}
              {style === "fedi" ? <WeddingRings linked={false} /> : null}
              {style === "champagne" ? <Toast clink={false} /> : null}
              {style === "luci" ? <Garden /> : null}
            </div>
            <Names content={content} hidden={silent === true} />
          </>
        )}
      </div>
    </Frame>
  );
}
