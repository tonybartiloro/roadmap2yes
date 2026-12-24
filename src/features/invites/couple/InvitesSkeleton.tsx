/** The Inviti tab while it comes, in its own shape. No imports: Persone loads it. */
export function InvitesSkeleton({ busy = false }: { busy?: boolean }) {
  return (
    <div className="flex flex-col gap-4" aria-busy={busy || undefined} data-testid="invites-skeleton">
      <div className="bg-muted h-[76px] animate-pulse rounded-xl" aria-hidden />
      <div className="bg-muted mt-1 h-11 w-56 animate-pulse rounded-md" aria-hidden />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start min-[73.75rem]:grid-cols-[minmax(0,1fr)_384px]">
        <div className="bg-muted h-[520px] animate-pulse rounded-xl lg:col-start-2 lg:row-start-1" aria-hidden />
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
          <div className="bg-muted h-96 animate-pulse rounded-xl" aria-hidden />
          <div className="bg-muted h-64 animate-pulse rounded-xl" aria-hidden />
          <div className="bg-muted h-64 animate-pulse rounded-xl" aria-hidden />
        </div>
      </div>
    </div>
  );
}
