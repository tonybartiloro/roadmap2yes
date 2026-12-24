/**
 * One colour, one meaning (design §2): yes/done/paid, no/late/over, waiting/estimated, and the
 * theme colour for plain amounts. Charts always write the meaning next to the colour.
 */
export type Tone = "yes" | "no" | "wait" | "primary";

export const TONE_FILL: Record<Tone, string> = {
  yes: "bg-success",
  no: "bg-destructive",
  wait: "bg-gold",
  primary: "bg-primary",
};

export const TONE_STROKE: Record<Tone, string> = {
  yes: "stroke-success",
  no: "stroke-destructive",
  wait: "stroke-gold",
  primary: "stroke-primary",
};
