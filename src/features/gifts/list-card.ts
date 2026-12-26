/**
 * The row of a column's title. Below 1024 px the tab names the column and the title stays for who
 * listens: with the focus it shows as a chip over the list, which does not move (WCAG 2.4.7). At the
 * right end and see-through for taps: "Da ringraziare" is under it on the left (QA-1).
 */
export const TAB_TITLE =
  "max-lg:[&:not(:focus-within)]:sr-only max-lg:focus-within:bg-surface max-lg:focus-within:ring-ring max-lg:focus-within:pointer-events-none max-lg:focus-within:absolute max-lg:focus-within:self-end max-lg:focus-within:z-10 max-lg:focus-within:rounded-lg max-lg:focus-within:px-4 max-lg:focus-within:py-1 max-lg:focus-within:shadow-md max-lg:focus-within:ring-2";

/** The one card of "Lista" and of "Ricevuti": rows divided by a line (design §5). */
export const LIST_CARD = "bg-card shadow-card divide-border divide-y rounded-lg lg:rounded-xl";

export const LIST_ROW =
  "focus-visible:ring-ring flex flex-col p-4 first:rounded-t-lg last:rounded-b-lg focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none lg:first:rounded-t-xl lg:last:rounded-b-xl";

/** A column with nothing to list says it in a card as wide as the list. */
export const EMPTY_CARD = "bg-card shadow-card text-muted-foreground rounded-lg p-4 lg:rounded-xl";
