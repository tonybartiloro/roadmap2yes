"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Is the component that started a write still there to show the answer? For `ask` of `useWrites`:
 * when it is gone, the answer goes to a message.
 */
export function useWatching(): () => boolean {
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return useCallback(() => here.current, []);
}
