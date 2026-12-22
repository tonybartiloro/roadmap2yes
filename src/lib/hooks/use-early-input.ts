"use client";

import { useLayoutEffect, useState, useSyncExternalStore } from "react";

const noop = () => () => {};

/** True only while React takes over the server HTML; false for anything mounted later in the browser. */
export function useHydrating(): boolean {
  return useSyncExternalStore(
    noop,
    () => false,
    () => true,
  );
}

const field = (id: string): HTMLInputElement | HTMLTextAreaElement | null => {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
};

/** Only a textarea: an `<input>` needs no early copy, so an access code is never kept here. */
const textareaValue = (id: string): string | null => {
  const el = field(id);
  return el instanceof HTMLTextAreaElement ? el.value : null;
};

/**
 * Keeps what was typed, autofilled or restored by the browser in a CONTROLLED text field before
 * hydration (a slow phone, a password manager). It lives only in the DOM: the state still holds the
 * server value, so the next render would wipe it. The hook hands it to `adopt` in the hydration
 * commit, before any input event.
 *
 * The value is read twice. React leaves an `<input>` alone while hydrating, so the commit has the
 * latest text; it RESETS a `<textarea>` that has a server text, so that one is read during the first
 * render, before React touches it.
 *
 * `id` is the id of the field. A field mounted later on the client is never read: `adopt` is not called.
 */
export function useEarlyInput(id: string, value: string, adopt: (typed: string) => void): void {
  const hydrating = useHydrating();
  const [atRender] = useState(() =>
    hydrating && typeof document !== "undefined" ? textareaValue(id) : null,
  );
  useLayoutEffect(() => {
    if (!hydrating) return;
    const now = field(id)?.value ?? null;
    const typed = now !== null && now !== value ? now : atRender;
    if (typed !== null && typed !== value) adopt(typed);
    // The hydration commit only: `value` is the server value here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
