const BLOCK = "animate-pulse motion-reduce:animate-none";
const CARD = `${BLOCK} bg-card shadow-card rounded-[24px]`;

/** The shape of Persone while the guests load: title, summary, five rows and, on a computer, the card. */
export default function GuestsLoading() {
  return (
    <div
      className="flex flex-col gap-4"
      role="status"
      aria-label="Sto caricando gli invitati"
      data-wide=""
    >
      <div className={`${BLOCK} bg-muted h-12 w-40 rounded-md`} />
      <div className="grid items-start gap-4 min-[1280px]:grid-cols-[minmax(0,1fr)_380px] min-[1680px]:grid-cols-[320px_minmax(0,1fr)_380px] lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className={`${CARD} h-44 min-[1680px]:col-span-1 min-[1680px]:h-96 lg:col-span-2`} />
        <div className="flex flex-col gap-1">
          {[0, 1, 2, 3, 4].map((index) => (
            <div key={index} className={`${BLOCK} bg-card h-[58px] rounded-lg`} />
          ))}
        </div>
        <div className={`${CARD} hidden h-96 lg:block`} />
      </div>
    </div>
  );
}
