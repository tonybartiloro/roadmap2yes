"use client";

import { useCallback, useState } from "react";
import { isReadingAgain } from "./return-read";

/**
 * A record (or its version) for a sheet. In ordinary times it is the page's own: the app does not read the page
 * again under an open sheet (`useReturnRefresh`). A sheet opened while such a read is still on its way keeps what
 * it showed, so that the new version does not pass for the one the person saw and "Salva" asks instead of writing
 * over the partner's change. `follow`, called as the sheet writes, goes back to the page's own.
 */
export function useAsOpened<T>(live: T): [T, () => void] {
  const [held, setHeld] = useState<{ value: T } | null>(() =>
    isReadingAgain() ? { value: live } : null,
  );
  const follow = useCallback(() => setHeld(null), []);
  return [held ? held.value : live, follow];
}
