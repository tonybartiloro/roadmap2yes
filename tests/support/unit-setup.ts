import { beforeAll } from "vitest";

// Sheets and views whose code comes on demand (`components/deferred.tsx`) are there at once in component tests,
// as in the app once the page has been idle. After the test file's mocks, and only where there is a DOM.
beforeAll(async () => {
  if (typeof document === "undefined") return;
  await (await import("@/components/deferred")).preloadAllDeferred();
});
