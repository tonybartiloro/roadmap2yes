import type { Metadata } from "next";
import { connection } from "next/server";
import { ServiceDownPage } from "@/components/ServiceDownPage";
import { readGuestContext } from "@/features/photos/device";
import { GuestPhotos } from "@/features/photos/public/GuestPhotos";
import { isPhotoTokenShape } from "@/features/photos/tokens";
import { loadPhotoPage } from "@/features/photos/uploads";
import { LinkUnavailable } from "@/features/rsvp/public/LinkUnavailable";
import { RsvpShell } from "@/features/rsvp/public/RsvpShell";

/** Static words on purpose: the preview and the tab never carry names. */
export const metadata: Metadata = {
  title: { absolute: "Foto e video" },
  description: "Mandaci le tue foto e i video",
  robots: { index: false, follow: false },
};

/**
 * The guests' photo page (FEAT-2026-035). The 404 of a dead address and the theme header come from the proxy,
 * as for `/rsvp/{token}`: the neutral view here is only for a gate that did not answer in time.
 */
export default async function PhotoGuestPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const result = isPhotoTokenShape(token)
    ? await loadPhotoPage({ token, ...(await readGuestContext()) })
    : ({ state: "neutral" } as const);

  if (result.state !== "ok") {
    return (
      <RsvpShell>
        {result.state === "retry" ? <ServiceDownPage reason="unreachable" /> : <LinkUnavailable />}
      </RsvpShell>
    );
  }
  return <GuestPhotos token={token} page={result.page} />;
}
