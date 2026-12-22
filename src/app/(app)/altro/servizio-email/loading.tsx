/** Skeleton of the page: title, status line and the fields. */
export default function EmailServiceLoading() {
  return (
    <div className="flex max-w-xl flex-col gap-6" role="status" aria-label="Sto caricando">
      <div className="bg-muted h-8 w-56 animate-pulse rounded-md motion-reduce:animate-none" />
      <div className="bg-muted h-6 w-72 max-w-full animate-pulse rounded-md motion-reduce:animate-none" />
      {[1, 2, 3].map((n) => (
        <div
          key={n}
          className="bg-muted h-11 animate-pulse rounded-md motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}
