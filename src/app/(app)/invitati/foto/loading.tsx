const BLOCK = "animate-pulse motion-reduce:animate-none";
const CARD = `${BLOCK} bg-card shadow-card rounded-[24px]`;

/** The shape of the photos page while it loads: title, two cards, grey squares, the column on a computer. */
export default function GuestPhotosLoading() {
  return (
    <div
      className="flex flex-col gap-4"
      role="status"
      aria-label="Sto caricando le foto"
      data-wide=""
    >
      <div className={`${BLOCK} bg-muted h-12 w-40 rounded-md`} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] min-[80rem]:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className={`${CARD} h-56`} />
          <div className="grid grid-cols-3 gap-1.5 md:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
              <div key={index} className={`${BLOCK} bg-muted aspect-square rounded-md`} />
            ))}
          </div>
        </div>
        <div className={`${CARD} hidden h-96 lg:block`} />
      </div>
    </div>
  );
}
