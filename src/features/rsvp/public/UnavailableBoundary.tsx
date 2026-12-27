"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { LinkUnavailable } from "./LinkUnavailable";

const Report = createContext<() => void>(() => {});

/** True when the form turned into the closed view during this visit: the gift section shows its closed intro. */
export const GiftClosedContext = createContext(false);

/** Called by the form or the gift section when the server says the link stopped working. */
export const useReportUnavailable = () => useContext(Report);

/**
 * Wraps the form and the gift section: when either learns that the link is dead (AC7), the whole
 * page becomes the neutral content, so no name or choice stays on screen.
 */
export function UnavailableBoundary({ children }: { children: ReactNode }) {
  const [dead, setDead] = useState(false);
  if (dead) {
    return (
      <div className="mx-auto w-full max-w-xl px-5 py-8 sm:px-6 sm:py-12">
        <LinkUnavailable moveFocus />
      </div>
    );
  }
  return <Report.Provider value={() => setDead(true)}>{children}</Report.Provider>;
}
