import { PublicShell } from "@/components/PublicShell";
import { Skeleton } from "@/components/Skeleton";

/** Skeleton of the onboarding: progress line, title and the first card, in the page's own frame. */
export default function OnboardingLoading() {
  return (
    <PublicShell>
      <div
        className="mx-auto flex w-full max-w-xl flex-col gap-6"
        role="status"
        aria-busy="true"
        aria-label="Sto preparando l'onboarding"
      >
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-3 w-full rounded-full" />
        <Skeleton className="h-9 w-4/5" />
        <Skeleton className="h-64 rounded-lg lg:rounded-xl" />
      </div>
    </PublicShell>
  );
}
