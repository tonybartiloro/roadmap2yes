/** Skeleton of the list: title and two groups of rows. */
export default function EmailTextsLoading() {
  return (
    <div className="flex max-w-xl flex-col gap-6" role="status" aria-label="Sto caricando">
      <div className="bg-muted h-8 w-56 animate-pulse rounded-md motion-reduce:animate-none" />
      {[4, 2].map((rows) => (
        <div key={rows} className="flex flex-col gap-2">
          <div className="bg-muted h-6 w-40 animate-pulse rounded-md motion-reduce:animate-none" />
          <div className="border-border bg-card divide-border divide-y rounded-lg border">
            {Array.from({ length: rows }, (_, index) => (
              <div key={index} className="h-20 animate-pulse motion-reduce:animate-none" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
