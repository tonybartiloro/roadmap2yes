"use client";

/**
 * The phone's Back button closes what is open over the page instead of leaving the page: a history entry of
 * the same address is added while it is open, and taken away when it is closed in any other way.
 */
import { useEffect, useRef } from "react";

export function useBackToClose(open: boolean, close: () => void) {
  const pushed = useRef(false);
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });

  useEffect(() => {
    const back = () => {
      window.history.scrollRestoration = "auto";
      if (!pushed.current) return;
      pushed.current = false;
      latest.current();
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  useEffect(() => {
    if (open && !pushed.current) {
      pushed.current = true;
      // On the entry we will come back to: the grid stays where the focus put it, not where it was.
      window.history.scrollRestoration = "manual";
      // Next's own keys are kept, so its router takes the step back as one of its own.
      window.history.pushState({ ...window.history.state, r2yViewer: true }, "");
    } else if (!open && pushed.current) {
      pushed.current = false;
      window.history.back();
    }
  }, [open]);
}
