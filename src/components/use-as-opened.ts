"use client";

import { useCallback, useState } from "react";

/**
 * A record (or its version) as it was when the sheet showing it opened. The page can be read again while the sheet
 * is open (the app coming back from the background), and the new version must not pass for the one the person saw:
 * "Salva" would write over the partner's change without asking. `follow`, called as the sheet writes, lets it read
 * the page again from then on (after a conflict or a lost answer).
 */
export function useAsOpened<T>(live: T): [T, () => void] {
  const [held, setHeld] = useState<{ value: T } | null>(() => ({ value: live }));
  const follow = useCallback(() => setHeld(null), []);
  return [held ? held.value : live, follow];
}
