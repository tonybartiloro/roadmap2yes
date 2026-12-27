/**
 * "Portami lì con" (FEAT-2026-039): the addresses that open a navigation app. Pure and client-safe. With the point
 * the couple confirmed, the app goes there; without it, to the written address.
 */
export type NavigationTarget = { address: string; lat: number | null; lon: number | null };

export type NavigationLink = { app: "google" | "apple" | "waze"; label: string; href: string };

export function navigationLinks({ address, lat, lon }: NavigationTarget): NavigationLink[] {
  const point = lat !== null && lon !== null ? `${lat},${lon}` : null;
  const to = encodeURIComponent(point ?? address);
  return [
    {
      app: "google",
      label: "Google",
      href: `https://www.google.com/maps/dir/?api=1&destination=${to}`,
    },
    { app: "apple", label: "Apple", href: `https://maps.apple.com/?daddr=${to}` },
    {
      app: "waze",
      label: "Waze",
      href: `https://waze.com/ul?${point ? "ll" : "q"}=${to}&navigate=yes`,
    },
  ];
}
