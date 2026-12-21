/** Skeleton of the form: back link, title, tabs and three fields. */
export default function EmailTextLoading() {
  return (
    <div className="flex max-w-xl flex-col gap-4" role="status" aria-label="Sto caricando">
      <div className="bg-muted h-11 w-40 animate-pulse rounded-md motion-reduce:animate-none" />
      <div className="bg-muted h-9 w-56 animate-pulse rounded-md motion-reduce:animate-none" />
      <div className="bg-muted h-11 w-48 animate-pulse rounded-md motion-reduce:animate-none" />
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="border-border bg-card h-24 animate-pulse rounded-lg border motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}
