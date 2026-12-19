import type { Locator, Page } from "@playwright/test";

/**
 * The Sonner toasts, shared by the specs (QA-5, FEAT-2026-016). Several toasts can stack: always
 * target one by its text, or the one in front, and use its "Annulla" at once (the 8 s expiry is proven
 * with a fake timer in the component tests, never waited out here).
 */

/** A toast by its text (several can be on screen); its "Annulla" is not the one of a sheet. */
export const toast = (page: Page, text: string | RegExp): Locator =>
  page.locator("[data-sonner-toast]").filter({ hasText: text });

/** The toast in front of the stack: the newest one. */
export const frontToast = (page: Page): Locator =>
  page.locator('li[data-sonner-toast][data-front="true"]');
