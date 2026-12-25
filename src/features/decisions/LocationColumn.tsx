"use client";

import { Suspense, use } from "react";
import { useRouter } from "next/navigation";
import { ErrorState } from "@/components/ErrorState";
import { Skeleton } from "@/components/Skeleton";
import { DecisionDetail } from "./DecisionDetail";
import { useFrame } from "./frame";
import type { DecisionDetailView } from "./types";

/** `null`: the read failed. `view: null`: there is no location choice. */
export type LocationRead = { view: DecisionDetailView | null; costsReady: boolean } | null;

/** The place the location will take, kept by CSS on a computer only. */
const PLACE =
  "hidden h-96 lg:block lg:col-span-full xl:col-span-1 xl:col-start-2 xl:row-span-2 xl:row-start-2";

function Loaded({ read }: { read: Promise<LocationRead> }) {
  const router = useRouter();
  const loaded = use(read);
  if (!loaded) {
    return (
      <div className="lg:col-span-full xl:col-span-1 xl:col-start-2 xl:row-start-2">
        <ErrorState
          title="Non riesco a mostrarti Data e location"
          description="Quello che avevi salvato non è andato perso. Riprova."
          onRetry={() => router.refresh()}
        />
      </div>
    );
  }
  return loaded.view ? (
    <DecisionDetail key={loaded.view.key} view={loaded.view} costsReady={loaded.costsReady} />
  ) : null;
}

/**
 * The right column of `/scelte`: the location, only on a computer. A phone never mounts it, so it
 * does not wait for the read.
 */
export function LocationColumn({ read }: { read: Promise<LocationRead> }) {
  const frame = useFrame();
  if (!frame?.wide) return frame?.hydrated ? null : <Skeleton className={PLACE} />;
  return (
    <Suspense fallback={<Skeleton className={PLACE} />}>
      <Loaded read={read} />
    </Suspense>
  );
}
