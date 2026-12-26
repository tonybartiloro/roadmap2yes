/** Hex colour `#RRGGBB`. */
export type Hex = `#${string}`;

/** Per-theme, per-mode tokens (design §5.2). `ring` is always `primary`. */
export interface ThemeTokens {
  background: Hex;
  foreground: Hex;
  card: Hex;
  muted: Hex;
  mutedForeground: Hex;
  primary: Hex;
  primaryForeground: Hex;
  /** Graphic only (rules, icons, bars; >=3:1 on background and card). NEVER text, NEVER on muted. */
  accent: Hex;
  /** Decorative. */
  border: Hex;
  /** Border of form fields (>=3:1). */
  input: Hex;
  /** Background for people and news only, never a state. */
  soft: Hex;
  /** Background of the Home header, behind the roses. */
  paper: Hex;
}

/** Semantic tokens shared by every theme, recomputed per mode (design §5.2). */
export interface SemanticTokens {
  success: Hex;
  successForeground: Hex;
  warning: Hex;
  warningForeground: Hex;
  destructive: Hex;
  destructiveForeground: Hex;
  /** Background under `destructive` (wine) text. */
  wineSoft: Hex;
  /** Waiting, estimated, provisional: graphic only, never text (use `goldText`). */
  gold: Hex;
  goldText: Hex;
  goldSoft: Hex;
}

/** Three soft lights behind the glass: every text and border must be readable on each of them. */
export type Glow = readonly [Hex, Hex, Hex];

export interface Theme {
  id: string;
  glow: { light: Glow; dark: Glow };
  name: string;
  mood: string;
  fonts: { heading: string; body: string };
  light: ThemeTokens;
  dark: ThemeTokens;
}

export type ThemeMode = "light" | "dark";
