"use client";

import { createContext, useContext } from "react";

/** What the frame (`DecisionsShell`) lends to the detail: it stays mounted, the detail does not. */
export interface DecisionsContext {
  /** The unsent note of a choice, by its key. */
  draft: (key: string) => string;
  setDraft: (key: string, text: string | ((current: string) => string)) => void;
  /** From 1024 px, held while a sheet is open. */
  wide: boolean;
  hydrated: boolean;
  /** Where the header of the frame takes the "+" on a computer. */
  actionSlot: HTMLElement | null;
}

export const Frame = createContext<DecisionsContext | null>(null);

/** `null` when the detail is drawn alone (tests). */
export const useFrame = (): DecisionsContext | null => useContext(Frame);
