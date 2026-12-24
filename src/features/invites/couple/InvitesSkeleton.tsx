/** The three blocks of the Inviti tab while they come (design 2.1, "Caricamento"). No imports: Persone loads it. */
export function InvitesSkeleton({ busy = false }: { busy?: boolean }) {
  return (
    <div className="flex flex-col gap-4" aria-busy={busy || undefined} data-testid="invites-skeleton">
      {[0, 1, 2].map((n) => (
        <div key={n} className="bg-muted h-24 animate-pulse rounded-md" aria-hidden />
      ))}
    </div>
  );
}
