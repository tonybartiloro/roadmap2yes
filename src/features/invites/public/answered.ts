"use client";

import { createContext, useContext } from "react";

/**
 * Kept apart on purpose: the answers form imports this, and it must not pull the layer, the fonts or the
 * engine into a page that has no invitation.
 */
export const Answered = createContext<() => void>(() => {});

/** For the form: to call when the answers are saved during this visit. Does nothing without an `InviteStage`. */
export const useReportAnswered = () => useContext(Answered);
