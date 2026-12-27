import { Arrive } from "@/components/motion/PageMotion";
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
      {/* the tabs have a row of their own only below the computer */}
      <div className={`${BLOCK} bg-muted h-12 rounded-full lg:hidden`} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] min-[80rem]:grid-cols-[minmax(0,1fr)_380px] min-[105rem]:grid-cols-[320px_minmax(0,1fr)_380px]">
        <div
          className={`${CARD} h-32 md:h-44 lg:col-span-2 min-[105rem]:col-span-1 min-[105rem]:h-96`}
        />
        <div className="flex flex-col gap-1">
          {[0, 1, 2, 3, 4].map((index) => (
            <div key={index} className={`${BLOCK} bg-card h-[58px] rounded-lg`} />
          ))}
        </div>
        <div className={`${CARD} hidden h-96 lg:block`} />
      </div>
      <Arrive />
    </div>
  );
}
