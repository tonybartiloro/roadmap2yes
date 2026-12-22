import { afterAll } from "vitest";

/** `TIME_BEFORE_UNMOUNT` of sonner is 200 ms. */
const TOAST_EXIT_MS = 250;

/**
 * For every test file that renders `<Toaster />`. A dismissed toast is removed by a timer that sonner
 * never clears: when a file ends right after a dismissal, it fires once jsdom is gone and fails the
 * whole run with "window is not defined" (CI of PR 31).
 */
export function waitForToastTimers(): void {
  afterAll(() => new Promise<void>((resolve) => setTimeout(resolve, TOAST_EXIT_MS)));
}
