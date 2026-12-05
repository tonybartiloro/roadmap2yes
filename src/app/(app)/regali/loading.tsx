const PULSE = "bg-muted animate-pulse motion-reduce:animate-none";

/** Skeleton while the gifts load: title, four tiles and three rows (design: Stati). */
export default function GiftsLoading() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Sto caricando la lista nozze">
      <div className={`${PULSE} h-8 w-40 rounded-md`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={`${PULSE} h-20 rounded-lg`} />
        ))}
      </div>
      {[0, 1, 2].map((index) => (
        <div key={index} className={`${PULSE} border-border bg-card h-16 rounded-lg border`} />
      ))}
    </div>
  );
}
